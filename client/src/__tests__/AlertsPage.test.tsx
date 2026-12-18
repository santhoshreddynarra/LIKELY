import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NotificationSummary,
  SavedSearchSummary,
  StudentAccountPayload
} from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { NotificationsRealtimeBridge } from "@/features/alerts/NotificationsRealtimeBridge";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { AlertsPage } from "@/pages/AlertsPage";
import { JobsPage } from "@/pages/JobsPage";

const mockAccount: StudentAccountPayload = {
  user: {
    id: "u-alert-1",
    email: "tanya@college.edu.in",
    fullName: "Tanya Rao",
    role: "STUDENT",
    isEmailVerified: false,
    onboardingCompleted: true,
    onboardingStep: 4,
    onboardingCompletedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: {
    id: "prof-1",
    userId: "u-alert-1",
    collegeName: "NIT Surathkal",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.6,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    phone: null,
    skills: ["TypeScript", "PostgreSQL"],
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: {
    id: "pref-1",
    userId: "u-alert-1",
    preferredRoles: ["Backend Engineer"],
    preferredTypes: ["INTERNSHIP"],
    preferredWorkModes: ["HYBRID"],
    preferredLocations: ["Bengaluru"],
    minStipendInr: null,
    minCtcLpa: null,
    emailAlertsEnabled: true,
    realtimeAlertsEnabled: true,
    digestFrequency: "INSTANT",
    minMatchScore: 65,
    alertGradYears: [],
    includePossiblyEligibleAlerts: true,
    telegramAlertsEnabled: false,
    telegramChatId: null,
    telegramOptedInAt: null,
    maxAlertsPerDay: 10,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
};

const unreadNotif: NotificationSummary = {
  id: "notif-1",
  userId: "u-alert-1",
  jobId: "job-1",
  savedSearchId: "ss-1",
  type: "JOB_MATCH",
  title: "Backend Node.js Intern at Razorflow",
  body: "Matched your profile (88% match · eligible).",
  matchScore: 88,
  eligibilityStatus: "ELIGIBLE",
  isRead: false,
  readAt: null,
  metadata: {
    jobSlug: "backend-node-razorflow",
    companyName: "Razorflow",
    applyUrl: "https://example.invalid/apply"
  },
  deliveries: [
    {
      id: "d1",
      channel: "IN_APP",
      status: "SENT",
      attempts: 1,
      lastError: null,
      sentAt: new Date().toISOString()
    },
    {
      id: "d2",
      channel: "EMAIL",
      status: "SENT",
      attempts: 1,
      lastError: null,
      sentAt: new Date().toISOString()
    }
  ],
  createdAt: new Date().toISOString()
};

const savedSearchItem: SavedSearchSummary = {
  id: "ss-1",
  userId: "u-alert-1",
  name: "2027 Backend Interns",
  queryFilters: {
    opportunityType: "INTERNSHIP",
    gradYear: 2027,
    skills: "TypeScript"
  },
  alertsEnabled: true,
  minMatchScore: 65,
  gradYears: [2027],
  lastTriggeredAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

const socketListeners = new Map<string, Set<(...args: unknown[]) => void>>();

const mockSocket = {
  connected: false,
  connect: vi.fn(() => {
    mockSocket.connected = true;
  }),
  disconnect: vi.fn(() => {
    mockSocket.connected = false;
  }),
  on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
    if (!socketListeners.has(event)) {
      socketListeners.set(event, new Set());
    }
    socketListeners.get(event)!.add(fn);
  }),
  off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
    socketListeners.get(event)?.delete(fn);
  })
};

vi.mock("@/lib/socket", () => ({
  getRealtimeSocket: () => mockSocket
}));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchNotifications: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    fetchAlertPreferences: vi.fn(),
    updateAlertPreferences: vi.fn(),
    fetchSavedSearches: vi.fn(),
    createSavedSearch: vi.fn(),
    updateSavedSearch: vi.fn(),
    deleteSavedSearch: vi.fn(),
    fetchJobs: vi.fn()
  };
});

describe("Phase 7 AlertsPage, Socket.IO Bridge, Preferences & Saved Searches UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    socketListeners.clear();
    mockSocket.connected = false;

    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(mockAccount);
    vi.mocked(api.fetchNotifications).mockResolvedValue({
      success: true,
      data: { notifications: [unreadNotif], unreadCount: 1 },
      meta: { page: 1, limit: 30, total: 1, totalPages: 1 }
    });
    vi.mocked(api.fetchAlertPreferences).mockResolvedValue(
      mockAccount.preference!
    );
    vi.mocked(api.fetchSavedSearches).mockResolvedValue([savedSearchItem]);
    vi.mocked(api.markNotificationRead).mockResolvedValue({
      ...unreadNotif,
      isRead: true
    });
    vi.mocked(api.markAllNotificationsRead).mockResolvedValue({ markedCount: 1 });
    vi.mocked(api.updateAlertPreferences).mockResolvedValue({
      ...mockAccount.preference!,
      telegramAlertsEnabled: true,
      telegramChatId: "998877665"
    });
    vi.mocked(api.updateSavedSearch).mockResolvedValue({
      ...savedSearchItem,
      alertsEnabled: false
    });
    vi.mocked(api.deleteSavedSearch).mockResolvedValue({
      id: "ss-1",
      deleted: true
    });
    vi.mocked(api.fetchJobs).mockResolvedValue({
      success: true,
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 1 }
    });
    vi.mocked(api.createSavedSearch).mockResolvedValue(savedSearchItem);
  });

  it("renders notification history, read actions, explicit Telegram opt-in validation, and saved searches", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <NotificationsRealtimeBridge />
            <MemoryRouter initialEntries={["/alerts"]}>
              <Routes>
                <Route path="/alerts" element={<AlertsPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByText("Backend Node.js Intern at Razorflow")
    ).toBeInTheDocument();
    expect(screen.getByText("1 unread")).toBeInTheDocument();
    expect(screen.getByText("In-App: SENT")).toBeInTheDocument();
    expect(screen.getByText("Email: SENT")).toBeInTheDocument();
    expect(screen.getByText("2027 Backend Interns")).toBeInTheDocument();

    // Mark single notification as read
    fireEvent.click(screen.getByRole("button", { name: /^Mark read$/i }));
    await waitFor(() => {
      expect(api.markNotificationRead).toHaveBeenCalledWith("notif-1");
    });

    // Enable Telegram opt-in WITHOUT Chat ID triggers inline validation error
    fireEvent.click(
      screen.getByLabelText(/Telegram bot alerts \(explicit opt-in\)/i)
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Save Alert Preferences/i })
    );
    expect(
      await screen.findByText(/Provide your numeric Telegram Chat ID/i)
    ).toBeInTheDocument();
    expect(api.updateAlertPreferences).not.toHaveBeenCalled();

    // Provide Chat ID, pick graduation year 2027, raise minMatchScore to 75, and save
    fireEvent.change(screen.getByLabelText(/^Telegram Chat ID$/i), {
      target: { value: "998877665" }
    });
    fireEvent.click(screen.getByRole("button", { name: "2027" }));
    fireEvent.change(screen.getByLabelText(/Minimum match score \(%\)/i), {
      target: { value: "75" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Save Alert Preferences/i })
    );

    await waitFor(() => {
      expect(api.updateAlertPreferences).toHaveBeenCalledWith(
        expect.objectContaining({
          telegramAlertsEnabled: true,
          telegramChatId: "998877665",
          alertGradYears: [2027],
          minMatchScore: 75
        })
      );
    });

    // Toggle saved search & delete saved search
    fireEvent.click(screen.getByRole("button", { name: /Alerts On/i }));
    await waitFor(() => {
      expect(api.updateSavedSearch).toHaveBeenCalledWith("ss-1", {
        alertsEnabled: false
      });
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Delete 2027 Backend Interns" })
    );
    await waitFor(() => {
      expect(api.deleteSavedSearch).toHaveBeenCalledWith("ss-1");
    });

    // Simulate real-time Socket.IO notification:new arriving from backend
    await waitFor(() => {
      expect(mockSocket.connect).toHaveBeenCalled();
    });
    const listeners = socketListeners.get("notification:new");
    expect(listeners?.size).toBeGreaterThan(0);
    for (const cb of listeners ?? []) {
      cb({
        ...unreadNotif,
        id: "notif-live-2",
        title: "Live WebSocket Intern at Kitegrid",
        body: "91% match via Socket.IO push."
      });
    }

    expect(
      await screen.findByText("Live WebSocket Intern at Kitegrid")
    ).toBeInTheDocument();
  });

  it("allows authenticated students to save filtered job searches from /jobs", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter
              initialEntries={[
                "/jobs?opportunityType=INTERNSHIP&gradYear=2027&skills=TypeScript"
              ]}
            >
              <Routes>
                <Route path="/jobs" element={<JobsPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const saveBtn = await screen.findByRole("button", {
      name: /Save search alert/i
    });
    fireEvent.click(saveBtn);

    fireEvent.change(screen.getByLabelText(/Saved search name/i), {
      target: { value: "2027 TS Interns" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Enable Alert for Current Filters/i })
    );

    await waitFor(() => {
      expect(api.createSavedSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "2027 TS Interns",
          gradYears: [2027],
          alertsEnabled: true,
          queryFilters: expect.objectContaining({
            opportunityType: "INTERNSHIP",
            gradYear: 2027,
            skills: "TypeScript"
          })
        })
      );
    });
  });
});
