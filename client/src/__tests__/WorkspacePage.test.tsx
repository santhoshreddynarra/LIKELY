import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { SAMPLE_PREVIEW_OPPORTUNITIES } from "@/features/opportunities/sampleOpportunities";
import { WorkspacePage } from "@/pages/WorkspacePage";

vi.mock("@/lib/api", () => ({
  fetchJobs: vi.fn().mockResolvedValue({
    success: true,
    data: SAMPLE_PREVIEW_OPPORTUNITIES,
    meta: { page: 1, limit: 12, total: 4, totalPages: 1 }
  }),
  fetchHealthStatus: vi.fn().mockResolvedValue({
    status: "ok",
    service: "likely-api",
    version: "0.1.0",
    apiVersion: "v1",
    environment: "development",
    timestamp: new Date().toISOString(),
    uptimeSeconds: 12,
    checks: {
      database: { status: "up", latencyMs: 4 },
      redis: { status: "up", latencyMs: 2 }
    }
  })
}));

vi.mock("@/lib/socket", () => ({
  getRealtimeSocket: () => ({
    connected: false,
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn()
  })
}));

function renderWorkspace() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <WorkspacePage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("WorkspacePage", () => {
  it("shows Application link unavailable when sample listing has no verified external URL and never opens example.invalid", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderWorkspace();

    expect(
      await screen.findByText(/Software Engineering Intern \(Backend & APIs\)/i)
    ).toBeInTheDocument();

    const reviewButtons = screen.getAllByRole("button", {
      name: /Review & Apply/i
    });
    fireEvent.click(reviewButtons[0]!);

    expect(
      screen.getByText(/Assisted application checklist/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Application link unavailable/i
    );

    const confirmBtn = screen.getByRole("button", {
      name: /Application link unavailable/i
    });
    expect(confirmBtn).toBeDisabled();

    const checkboxes = screen.getAllByRole("checkbox");
    for (const checkbox of checkboxes) {
      if (!(checkbox as HTMLInputElement).checked) {
        fireEvent.click(checkbox);
      }
    }

    // Even after checklist checkboxes are checked, missing external URL keeps redirect blocked
    expect(confirmBtn).toBeDisabled();
    expect(openSpy).not.toHaveBeenCalled();
    openSpy.mockRestore();
  });

  it("opens verified external applicationUrl (or sourceUrl fallback) in a new tab when Review & Apply completes", async () => {
    const apiModule = await import("@/lib/api");
    vi.mocked(apiModule.fetchJobs).mockResolvedValueOnce({
      success: true,
      data: [
        {
          ...SAMPLE_PREVIEW_OPPORTUNITIES[0]!,
          applicationUrl: "https://careers.razorpay.com/jobs/backend-intern",
          sourceUrl: "https://www.linkedin.com/jobs/view/123456",
          sourcePlatform: "Company Website",
          applyUrl: "https://careers.razorpay.com/jobs/backend-intern"
        },
        {
          ...SAMPLE_PREVIEW_OPPORTUNITIES[1]!,
          applyUrl: "https://example.invalid/apply/should-be-ignored",
          applicationUrl: null,
          sourceUrl: "https://www.linkedin.com/jobs/view/987654",
          sourcePlatform: "LinkedIn"
        }
      ],
      meta: { page: 1, limit: 12, total: 2, totalPages: 1 }
    });

    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderWorkspace();

    expect(
      await screen.findByText(/Software Engineering Intern \(Backend & APIs\)/i)
    ).toBeInTheDocument();

    const reviewButtons = screen.getAllByRole("button", {
      name: /Review & Apply/i
    });

    // 1. Direct applicationUrl takes precedence over sourceUrl
    fireEvent.click(reviewButtons[0]!);
    for (const checkbox of screen.getAllByRole("checkbox")) {
      if (!(checkbox as HTMLInputElement).checked) {
        fireEvent.click(checkbox);
      }
    }
    fireEvent.click(
      screen.getByRole("button", { name: /Open Official Application/i })
    );
    expect(openSpy).toHaveBeenCalledWith(
      "https://careers.razorpay.com/jobs/backend-intern",
      "_blank",
      "noopener,noreferrer"
    );

    // 2. Invalid placeholder applyUrl falls back cleanly to verified LinkedIn sourceUrl
    fireEvent.click(reviewButtons[1]!);
    for (const checkbox of screen.getAllByRole("checkbox")) {
      if (!(checkbox as HTMLInputElement).checked) {
        fireEvent.click(checkbox);
      }
    }
    fireEvent.click(
      screen.getByRole("button", { name: /Open Original Listing/i })
    );
    expect(openSpy).toHaveBeenCalledWith(
      "https://www.linkedin.com/jobs/view/987654",
      "_blank",
      "noopener,noreferrer"
    );

    openSpy.mockRestore();
  });

  it("displays PostgreSQL and Redis status in Platform Health view", async () => {
    renderWorkspace();

    fireEvent.click(screen.getByRole("button", { name: /Platform Health/i }));

    expect(
      await screen.findByRole("heading", { name: /Redis & BullMQ/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /PostgreSQL/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/^up$/i)).toHaveLength(2);
  });
});
