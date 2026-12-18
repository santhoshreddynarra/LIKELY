import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResumeSummary, StudentAccountPayload } from "@likely/shared";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthContext";
import * as api from "@/lib/api";
import { ResumesPage } from "@/pages/ResumesPage";

const mockAccount: StudentAccountPayload = {
  user: {
    id: "u-res-1",
    email: "rohan@college.edu.in",
    fullName: "Rohan Verma",
    role: "STUDENT",
    isEmailVerified: false,
    onboardingCompleted: true,
    onboardingStep: 3,
    onboardingCompletedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  profile: {
    id: "p-res-1",
    userId: "u-res-1",
    collegeName: "NIT Surathkal",
    degree: "B.Tech",
    branch: "CSE",
    graduationYear: 2027,
    cgpa: 8.6,
    activeBacklogs: 0,
    city: "Bengaluru",
    state: "Karnataka",
    phone: null,
    skills: ["Python", "TypeScript"],
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  preference: null
};

const parsedPdfResume: ResumeSummary = {
  id: "res-1",
  userId: "u-res-1",
  title: "Backend SWE v1",
  fileName: "rohan_resume.pdf",
  mimeType: "application/pdf",
  fileSizeBytes: 24576,
  parseStatus: "COMPLETED",
  parseError: null,
  extractedText: "Rohan Verma\nB.Tech CSE NIT Surathkal 2027\nSkills: Python, TypeScript",
  parsedSkills: ["Python", "TypeScript"],
  parsedData: {
    name: "Rohan Verma",
    education: [
      {
        institution: "NIT Surathkal",
        degree: "B.Tech",
        branch: "CSE",
        graduationYear: 2027,
        cgpa: 8.6
      }
    ],
    graduationYear: 2027,
    skills: ["Python", "TypeScript"],
    experience: [
      {
        role: "SDE Intern",
        organization: "FinStack India",
        duration: "May 2025 - Jul 2025",
        highlights: ["Built REST endpoints"]
      }
    ],
    projects: [
      {
        title: "Likely Tracker",
        technologies: ["React", "PostgreSQL"],
        description: "Built internship discovery tracker"
      }
    ],
    technologies: ["PostgreSQL", "React"],
    warnings: []
  },
  reviewedData: null,
  isReviewed: false,
  isPrimary: true,
  parsedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

const scannedResume: ResumeSummary = {
  id: "res-scanned",
  userId: "u-res-1",
  title: "Scanned Resume",
  fileName: "scan_only.pdf",
  mimeType: "application/pdf",
  fileSizeBytes: 4096,
  parseStatus: "SCANNED_PDF",
  parseError: "No selectable text extracted (likely a scanned image PDF).",
  extractedText: null,
  parsedSkills: [],
  parsedData: {
    name: null,
    education: [],
    graduationYear: null,
    skills: [],
    experience: [],
    projects: [],
    technologies: [],
    warnings: [
      "Scanned PDF or empty selectable text detected; upload a text-based PDF/DOCX or enter fields manually."
    ]
  },
  reviewedData: null,
  isReviewed: false,
  isPrimary: true,
  parsedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    fetchCurrentAccount: vi.fn(),
    fetchResumes: vi.fn(),
    uploadResumeFile: vi.fn(),
    updateResumeReview: vi.fn(),
    deleteResumeFile: vi.fn(),
    fetchNotifications: vi.fn().mockResolvedValue({
      success: true,
      data: { notifications: [], unreadCount: 0 },
      meta: { page: 1, limit: 5, total: 0, totalPages: 1 }
    })
  };
});

function renderResumesPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={["/resumes"]}>
            <ResumesPage />
          </MemoryRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe("ResumesPage upload, preview, review, and deletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchCurrentAccount).mockResolvedValue(mockAccount);
  });

  it("rejects unsupported non-PDF/DOCX files cleanly on upload", async () => {
    vi.mocked(api.fetchResumes).mockResolvedValue([]);
    renderResumesPage();

    const fileInput = await screen.findByLabelText("Resume file (PDF or DOCX)");
    const txtFile = new File(["plain text resume"], "notes.txt", {
      type: "text/plain"
    });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });

    expect(
      await screen.findByText(/Unsupported format '\.txt'/i)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Upload & Extract Resume/i })
    );
    expect(api.uploadResumeFile).not.toHaveBeenCalled();
  });

  it("uploads a PDF resume, renders extracted structured details, and saves reviewed edits", async () => {
    vi.mocked(api.fetchResumes)
      .mockResolvedValueOnce([])
      .mockResolvedValue([parsedPdfResume]);
    vi.mocked(api.uploadResumeFile).mockResolvedValue(parsedPdfResume);
    vi.mocked(api.updateResumeReview).mockResolvedValue({
      ...parsedPdfResume,
      isReviewed: true
    });

    renderResumesPage();

    const fileInput = await screen.findByLabelText("Resume file (PDF or DOCX)");
    const pdfFile = new File(["%PDF-1.4\n1 0 obj\n"], "rohan_resume.pdf", {
      type: "application/pdf"
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    const titleInput = screen.getByLabelText("Version label (optional)");
    fireEvent.change(titleInput, { target: { value: "Backend SWE v1" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Upload & Extract Resume/i })
    );

    await waitFor(() => {
      expect(api.uploadResumeFile).toHaveBeenCalledTimes(1);
    });
    const uploadedFormData = vi.mocked(api.uploadResumeFile).mock.calls[0]?.[0];
    expect(uploadedFormData).toBeInstanceOf(FormData);
    expect(uploadedFormData?.get("title")).toBe("Backend SWE v1");

    const extractedNameInput = (await screen.findByLabelText(
      "Extracted name"
    )) as HTMLInputElement;
    expect(extractedNameInput.value).toBe("Rohan Verma");
    expect(
      (screen.getByLabelText("Graduation year") as HTMLInputElement).value
    ).toBe("2027");
    expect(screen.getByText("Education (1)")).toBeInTheDocument();
    expect(screen.getByText("Experience (1)")).toBeInTheDocument();
    expect(screen.getByText("Projects (1)")).toBeInTheDocument();
    expect(screen.getByDisplayValue("NIT Surathkal")).toBeInTheDocument();
    expect(screen.getByDisplayValue("SDE Intern")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Likely Tracker")).toBeInTheDocument();
    expect(screen.getByText("PostgreSQL")).toBeInTheDocument();

    const downloadLink = screen.getByRole("link", {
      name: "Download Backend SWE v1"
    });
    expect(downloadLink).toHaveAttribute(
      "href",
      expect.stringContaining("/api/v1/resumes/res-1/download")
    );

    // Edit extracted name, add a skill, and sync to Student Profile
    fireEvent.change(extractedNameInput, {
      target: { value: "Rohan K. Verma" }
    });
    const skillInput = screen.getByPlaceholderText("Add skill");
    fireEvent.change(skillInput, { target: { value: "Docker" } });
    fireEvent.keyDown(skillInput, { key: "Enter", code: "Enter" });

    const syncCheckbox = screen.getByLabelText(
      /Also sync reviewed skills & education/i
    );
    expect(syncCheckbox).toBeChecked();
    fireEvent.click(
      screen.getByRole("button", { name: /Save Reviewed Resume/i })
    );

    await waitFor(() => {
      expect(api.updateResumeReview).toHaveBeenCalledWith(
        "res-1",
        expect.objectContaining({
          syncToProfile: true,
          reviewedData: expect.objectContaining({
            name: "Rohan K. Verma",
            skills: expect.arrayContaining(["Python", "TypeScript", "Docker"])
          })
        })
      );
    });
  });

  it("displays a clear scanned PDF warning without fabricated fields and supports deletion", async () => {
    vi.mocked(api.fetchResumes)
      .mockResolvedValueOnce([scannedResume])
      .mockResolvedValue([]);
    vi.mocked(api.deleteResumeFile).mockResolvedValue({
      id: "res-scanned",
      deleted: true
    });

    renderResumesPage();

    expect(
      await screen.findByText(/Scanned PDF detected — no selectable text found/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Education (0)")).toBeInTheDocument();
    expect(screen.getByText("Experience (0)")).toBeInTheDocument();
    expect(screen.getByText("Projects (0)")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Delete Scanned Resume" })
    );

    await waitFor(() => {
      expect(api.deleteResumeFile).toHaveBeenCalledWith("res-scanned");
    });
  });
});
