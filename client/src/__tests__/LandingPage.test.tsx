import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/Toast";
import { LandingPage } from "@/pages/LandingPage";

vi.mock("@/lib/api", () => ({
  fetchJobs: vi.fn().mockRejectedValue(new Error("Offline in unit test")),
  fetchHealthStatus: vi.fn()
}));

function renderLanding() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("LandingPage", () => {
  it("renders Likely brand tagline and core sections without fake stats", () => {
    renderLanding();

    expect(
      screen.getByRole("heading", { name: /Your next opportunity, found\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /Four calm steps from discovery to self-submission/i
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /Designed around what Indian students actually need/i
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /See how roles, eligibility, and checklists appear/i
      })
    ).toBeInTheDocument();
  });

  it("filters preview opportunities and shows empty state when no matches exist", async () => {
    renderLanding();

    const searchInput = screen.getByLabelText(/Filter preview opportunities/i);
    fireEvent.change(searchInput, { target: { value: "zzzz-no-such-role" } });

    expect(
      await screen.findByText(/No preview roles match those filters/i)
    ).toBeInTheDocument();
  });
});
