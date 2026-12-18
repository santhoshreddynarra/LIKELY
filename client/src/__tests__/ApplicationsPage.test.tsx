import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApplicationStatus,
  ApplicationSummary,
  StudentAccountPayload
} from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { ApplicationsPage } from "@/pages/ApplicationsPage";
import { JobDetailPage } from "@/pages/JobDetailPage";

const mockAccount: StudentAccountPayload = {
  user: {
    id: "u-app-1",
    email: "devika@college.edu.in",
    fullName: "Devika Nair",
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
    userId: "u-app-1",
    collegeName: "NIT Surathkal",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.6,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    phone: "+91 9876543210",
    skills: ["TypeScript", "Node.js", "PostgreSQL"],
    linkedinUrl: "https://linkedin.com/in/devika",
    githubUrl: "https://github.com/devika",
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: null
};

const baseCounts: Record<ApplicationStatus, number> = {
  INTERESTED: 1,
  SAVED: 0,
  APPLIED: 0,
  ONLINE_ASSESSMENT: 0,
  INTERVIEW: 0,
  SELECTED: 0,
  REJECTED: 0,
  WITHDRAWN: 0
};

const mockApp: ApplicationSummary = {
  id: "app-1",
  userId: "u-app-1",
  jobId: "job-1",
  resumeId: "res-backend",
  recommendedResumeId: "res-backend",
  status: "INTERESTED",
  portalSupportLevel: "GREENHOUSE_API_SCHEMA",
  portalCompatibilityNote:
    "Extracted official application questions from Greenhouse public Job Board API.",
  allAnswersApproved: false,
  externalApplyUrl: "https://boards.greenhouse.io/razorflow/jobs/12345",
  portalOpenedAt: null,
  appliedAt: null,
  statusUpdatedAt: new Date().toISOString(),
  notes: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  job: {
    id: "job-1",
    title: "Backend Node.js Intern",
    slug: "backend-nodejs-intern",
    opportunityType: "INTERNSHIP",
    workMode: "HYBRID",
    status: "ACTIVE",
    location: "Bengaluru, Karnataka",
    isIndiaRemote: false,
    stipendMin: 45000,
    stipendMax: 55000,
    ctcMinLpa: null,
    ctcMaxLpa: null,
    currency: "INR",
    durationMonths: 6,
    minCgpa: 7.5,
    maxActiveBacklogs: 0,
    eligibleBranches: ["CSE", "IT"],
    eligibleDegrees: ["B.Tech"],
    eligibleGradYears: [2027],
    description: "Build Node.js and PostgreSQL REST APIs.",
    eligibilityNotes: "2027 batch.",
    applyUrl: "https://boards.greenhouse.io/razorflow/jobs/12345",
    deadlineAt: null,
    postedAt: new Date().toISOString(),
    company: {
      id: "c1",
      name: "Razorflow India",
      slug: "razorflow-india",
      websiteUrl: null,
      logoUrl: null,
      industry: "Fintech",
      headquarters: "Bengaluru",
      isVerified: true
    },
    skills: [
      { id: "s1", name: "TypeScript", normalizedName: "typescript", isRequired: true }
    ]
  },
  resumeCandidates: [
    {
      resumeId: "res-backend",
      title: "Backend Node CV",
      fileName: "backend_cv.pdf",
      isPrimary: true,
      matchScore: 91,
      eligibilityStatus: "ELIGIBLE",
      matchedSkills: ["TypeScript", "Node.js", "PostgreSQL"],
      reason: "Matched 3 job skills with 91% overall fit."
    },
    {
      resumeId: "res-ml",
      title: "ML Research CV",
      fileName: "ml_cv.pdf",
      isPrimary: false,
      matchScore: 54,
      eligibilityStatus: "ELIGIBLE",
      matchedSkills: [],
      reason: "54% overall alignment with role criteria."
    }
  ],
  questions: [
    {
      id: "q1",
      prompt: "Why do you want to join Razorflow India?",
      fieldName: "question_why",
      type: "TEXTAREA",
      required: true,
      options: [],
      source: "GREENHOUSE",
      answer:
        "As a B.Tech CSE student at NIT Surathkal, I am excited to apply for Backend Node.js Intern.",
      approved: false,
      editedByUser: false,
      usedFacts: ["Degree: B.Tech", "College: NIT Surathkal"],
      missingFacts: []
    }
  ],
  autofill: {
    portalSupportLevel: "GREENHOUSE_API_SCHEMA",
    supported: true,
    portalUrl: "https://boards.greenhouse.io/razorflow/jobs/12345",
    compatibilityNotice:
      "Greenhouse questions extracted cleanly. Review and submit manually.",
    safetyGuarantee:
      "Likely never submits applications automatically and never bypasses CAPTCHAs or logins.",
    prefillUrl: null,
    fieldMappings: [
      {
        fieldName: "question_why",
        label: "Why do you want to join Razorflow India?",
        value: "As a B.Tech CSE student at NIT Surathkal...",
        approved: false,
        source: "GREENHOUSE"
      }
    ]
  },
  history: [
    {
      id: "h1",
      applicationId: "app-1",
      previousStatus: null,
      nextStatus: "INTERESTED",
      action: "PREPARED",
      note: 'Prepared assisted draft using resume "Backend Node CV".',
      metadata: null,
      createdAt: new Date().toISOString()
    }
  ]
};

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchNotifications: vi.fn(),
    fetchApplications: vi.fn(),
    prepareApplication: vi.fn(),
    fetchJobByIdentifier: vi.fn(),
    updateApplication: vi.fn(),
    updateApplicationAnswers: vi.fn(),
    addCustomApplicationQuestion: vi.fn(),
    deleteApplication: vi.fn()
  };
});

describe("Phase 8 ApplicationsPage — Resume Choice, Editing, Approval & Tracking UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(mockAccount);
    vi.mocked(api.fetchNotifications).mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    });
    vi.mocked(api.fetchApplications).mockResolvedValue({
      applications: [mockApp],
      countsByStatus: baseCounts
    });
    vi.mocked(api.updateApplication).mockResolvedValue({
      ...mockApp,
      status: "APPLIED"
    });
    vi.mocked(api.updateApplicationAnswers).mockResolvedValue({
      ...mockApp,
      allAnswersApproved: true,
      questions: [{ ...mockApp.questions[0]!, approved: true }]
    });
    vi.mocked(api.addCustomApplicationQuestion).mockResolvedValue(mockApp);
    vi.mocked(api.deleteApplication).mockResolvedValue({
      id: "app-1",
      deleted: true
    });
    vi.mocked(api.fetchJobByIdentifier).mockResolvedValue(mockApp.job);
    vi.mocked(api.prepareApplication).mockResolvedValue(mockApp);
  });

  it("renders best resume, safety notice, editable draft copy/approval, custom questions, and all 8 status options", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true
    });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/applications"]}>
              <Routes>
                <Route path="/applications" element={<ApplicationsPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(
      await screen.findByText(/Review and approve every answer, then submit manually/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Best Fit")).toBeInTheDocument();
    expect(screen.getByText("91% match")).toBeInTheDocument();
    expect(
      screen.getByText(/Online assessment \(0\)/i)
    ).toBeInTheDocument();

    // Edit draft answer & copy it
    const textarea = screen.getByLabelText(
      /Draft answer for Why do you want to join Razorflow India\?/i
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "Concise approved response referencing NIT Surathkal." }
    });

    fireEvent.click(screen.getByRole("button", { name: /^Copy$/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "Concise approved response referencing NIT Surathkal."
      );
    });

    // Approve all answers
    fireEvent.click(
      screen.getByRole("button", { name: /Approve All Answers/i })
    );
    await waitFor(() => {
      expect(api.updateApplicationAnswers).toHaveBeenCalledWith(
        "app-1",
        expect.objectContaining({
          approveAll: true,
          answers: [
            expect.objectContaining({
              questionId: "q1",
              answer: "Concise approved response referencing NIT Surathkal.",
              approved: true
            })
          ]
        })
      );
    });

    // Switch to ML resume version
    fireEvent.click(screen.getByRole("button", { name: /Use Version/i }));
    await waitFor(() => {
      expect(api.updateApplication).toHaveBeenCalledWith("app-1", {
        resumeId: "res-ml"
      });
    });

    // Add custom portal question
    fireEvent.change(screen.getByLabelText(/Custom portal question/i), {
      target: { value: "Describe your REST API project" }
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Add & Draft Answer/i })
    );
    await waitFor(() => {
      expect(api.addCustomApplicationQuestion).toHaveBeenCalledWith("app-1", {
        prompt: "Describe your REST API project",
        required: false,
        type: "TEXTAREA"
      });
    });

    // Open official portal logs recordPortalOpen without auto-submitting
    fireEvent.click(
      screen.getByRole("button", { name: /Open Official Portal/i })
    );
    await waitFor(() => {
      expect(api.updateApplication).toHaveBeenCalledWith("app-1", {
        recordPortalOpen: true
      });
    });

    // Transition status to Applied with manual submission confirmation
    fireEvent.change(screen.getByLabelText(/Application status/i), {
      target: { value: "APPLIED" }
    });
    fireEvent.click(
      screen.getByLabelText(/personally reviewed the answers and performed/i)
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Save Status & Notes/i })
    );

    await waitFor(() => {
      expect(api.updateApplication).toHaveBeenCalledWith(
        "app-1",
        expect.objectContaining({
          status: "APPLIED",
          confirmManualSubmission: true
        })
      );
    });

    openSpy.mockRestore();
  });

  it("prepares an assisted application directly from JobDetailPage without auto-submitting", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    });

    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={["/jobs/backend-nodejs-intern"]}>
              <Routes>
                <Route path="/jobs/:identifier" element={<JobDetailPage />} />
                <Route path="/applications" element={<ApplicationsPage />} />
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    );

    const prepBtn = await screen.findByRole("button", {
      name: /Prepare Assisted Application/i
    });
    fireEvent.click(prepBtn);

    await waitFor(() => {
      expect(api.prepareApplication).toHaveBeenCalledWith({
        jobId: "job-1",
        initialStatus: "INTERESTED"
      });
    });

    expect(
      await screen.findByText(/1\. Selected Resume Version/i)
    ).toBeInTheDocument();
  });
});
