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
  it("loads live opportunities, opens assisted checklist modal, and triggers toast", async () => {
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

    const confirmBtn = screen.getByRole("button", {
      name: /Open Official Application/i
    });
    expect(confirmBtn).toBeDisabled();

    const checkboxes = screen.getAllByRole("checkbox");
    for (const checkbox of checkboxes) {
      if (!(checkbox as HTMLInputElement).checked) {
        fireEvent.click(checkbox);
      }
    }

    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);

    expect(
      await screen.findByText(/Assisted application review ready/i)
    ).toBeInTheDocument();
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
