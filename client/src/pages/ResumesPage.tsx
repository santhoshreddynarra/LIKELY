import { useEffect, useState, type FormEvent } from "react";
import type {
  ResumeEducationEntry,
  ResumeExperienceEntry,
  ResumeProjectEntry,
  ResumeSummary,
  StructuredResumeData
} from "@likely/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Save,
  Star,
  Trash2,
  Upload
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { TagInput } from "@/components/ui/TagInput";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import { SKILL_SUGGESTIONS } from "@/features/onboarding/options";
import {
  deleteResumeFile,
  extractApiErrorMessage,
  fetchResumes,
  getResumeDownloadUrl,
  updateResumeReview,
  uploadResumeFile
} from "@/lib/api";
import { cn } from "@/lib/cn";

const MAX_SIZE_BYTES = 5 * 1024 * 1024;

function createEmptyStructuredData(): StructuredResumeData {
  return {
    name: null,
    education: [],
    graduationYear: null,
    skills: [],
    experience: [],
    projects: [],
    technologies: [],
    warnings: []
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function ResumesPage() {
  const queryClient = useQueryClient();
  const { refreshAccount } = useAuth();
  const { notify } = useToast();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadAsPrimary, setUploadAsPrimary] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeResumeId, setActiveResumeId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [draftData, setDraftData] = useState<StructuredResumeData>(
    createEmptyStructuredData()
  );
  const [syncToProfile, setSyncToProfile] = useState(true);
  const [showRawText, setShowRawText] = useState(false);

  const resumesQuery = useQuery({
    queryKey: ["resumes"],
    queryFn: fetchResumes
  });

  const resumes = resumesQuery.data ?? [];

  const activeResume: ResumeSummary | null =
    resumes.find((r) => r.id === activeResumeId) ?? resumes[0] ?? null;

  useEffect(() => {
    if (!activeResume) return;
    if (activeResumeId !== activeResume.id) {
      setActiveResumeId(activeResume.id);
    }
    setEditTitle(activeResume.title);
    setDraftData(
      activeResume.reviewedData ??
        activeResume.parsedData ??
        createEmptyStructuredData()
    );
  }, [activeResume?.id]);

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) => uploadResumeFile(formData),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail"] });
      setSelectedFile(null);
      setUploadTitle("");
      setUploadAsPrimary(false);
      setUploadError(null);
      setActiveResumeId(created.id);
      setEditTitle(created.title);
      setDraftData(
        created.reviewedData ??
          created.parsedData ??
          createEmptyStructuredData()
      );
      notify({
        title:
          created.parseStatus === "SCANNED_PDF"
            ? "Scanned PDF uploaded"
            : "Resume uploaded & parsed",
        description:
          created.parseStatus === "SCANNED_PDF"
            ? "No selectable text found. Add details manually or upload a text-based PDF/DOCX."
            : "Review the extracted information below and save any edits.",
        variant: created.parseStatus === "SCANNED_PDF" ? "warning" : "success"
      });
    },
    onError: (err) => {
      setUploadError(
        extractApiErrorMessage(err, "Failed to upload resume.")
      );
    }
  });

  const saveReviewMutation = useMutation({
    mutationFn: ({
      id,
      payload
    }: {
      id: string;
      payload: Parameters<typeof updateResumeReview>[1];
    }) => updateResumeReview(id, payload),
    onSuccess: async (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail"] });
      if (syncToProfile) {
        await refreshAccount();
      }
      setEditTitle(updated.title);
      setDraftData(
        updated.reviewedData ??
          updated.parsedData ??
          createEmptyStructuredData()
      );
      notify({
        title: "Resume review saved",
        description: syncToProfile
          ? "Saved changes and synced skills & education to your profile."
          : "Saved your edited resume details.",
        variant: "success"
      });
    },
    onError: (err) => {
      notify({
        title: "Could not save resume changes",
        description: extractApiErrorMessage(err),
        variant: "error"
      });
    }
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (id: string) => updateResumeReview(id, { isPrimary: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail"] });
      notify({ title: "Primary resume updated", variant: "info" });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteResumeFile(id),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail"] });
      if (activeResumeId === res.id) {
        setActiveResumeId(null);
      }
      notify({
        title: "Resume deleted",
        description: "Removed both the database record and private stored file.",
        variant: "info"
      });
    }
  });

  const validateClientFile = (file: File | null): string | null => {
    if (!file) {
      return "Please select a PDF or DOCX resume file.";
    }
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".pdf") && !lowerName.endsWith(".docx")) {
      const ext = file.name.includes(".")
        ? `.${file.name.split(".").pop()}`
        : "(no extension)";
      return `Unsupported format '${ext}'. Please upload a PDF (.pdf) or Word (.docx) file.`;
    }
    if (file.size === 0) {
      return "Selected file is empty (0 bytes).";
    }
    if (file.size > MAX_SIZE_BYTES) {
      return "File exceeds the 5 MB maximum upload limit.";
    }
    return null;
  };

  const handleFileChange = (file: File | null) => {
    setSelectedFile(file);
    if (!file) {
      setUploadError(null);
      return;
    }
    setUploadError(validateClientFile(file));
  };

  const handleUploadSubmit = (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateClientFile(selectedFile);
    if (validationError || !selectedFile) {
      setUploadError(validationError || "Please choose a valid file.");
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);
    if (uploadTitle.trim()) {
      formData.append("title", uploadTitle.trim());
    }
    if (uploadAsPrimary) {
      formData.append("isPrimary", "true");
    }

    uploadMutation.mutate(formData);
  };

  const handleSaveReview = (event: FormEvent) => {
    event.preventDefault();
    if (!activeResume) return;

    saveReviewMutation.mutate({
      id: activeResume.id,
      payload: {
        title: editTitle.trim() || activeResume.title,
        reviewedData: draftData,
        syncToProfile
      }
    });
  };

  const updateEducation = (
    idx: number,
    patch: Partial<ResumeEducationEntry>
  ) => {
    setDraftData((prev) => ({
      ...prev,
      education: prev.education.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      )
    }));
  };

  const updateExperience = (
    idx: number,
    patch: Partial<ResumeExperienceEntry>
  ) => {
    setDraftData((prev) => ({
      ...prev,
      experience: prev.experience.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      )
    }));
  };

  const updateProject = (idx: number, patch: Partial<ResumeProjectEntry>) => {
    setDraftData((prev) => ({
      ...prev,
      projects: prev.projects.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      )
    }));
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-6 border-b border-border pb-6">
          <Badge variant="accent" className="mb-2">
            Resume Intelligence
          </Badge>
          <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
            Manage & Review Your Resumes
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Upload PDF or DOCX resume versions. Files are stored privately and
            extracted fields can be reviewed or edited before syncing to your
            profile.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Upload + Versions */}
          <div className="space-y-6 lg:col-span-4">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-accent" />
                  <CardTitle>Upload Resume</CardTitle>
                </div>
                <CardDescription>
                  Supported formats: PDF (.pdf) and Word (.docx) up to 5 MB.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUploadSubmit} noValidate className="space-y-4">
                  {uploadError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
                    >
                      {uploadError}
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="resume-file-input"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Resume file (PDF or DOCX)
                    </label>
                    <input
                      id="resume-file-input"
                      type="file"
                      accept=".pdf,.docx"
                      onChange={(e) =>
                        handleFileChange(e.target.files?.[0] ?? null)
                      }
                      className="block w-full rounded-lg border border-border-strong bg-surface p-2 text-xs text-ink file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-accent hover:file:bg-accent-border/40"
                    />
                  </div>

                  <Input
                    label="Version label (optional)"
                    placeholder="e.g. Backend SWE Resume v2"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                  />

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={uploadAsPrimary}
                      onChange={(e) => setUploadAsPrimary(e.target.checked)}
                      className="h-3.5 w-3.5 accent-accent"
                    />
                    <span>Set as primary resume</span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={uploadMutation.isPending}
                    className="w-full"
                    leftIcon={<Upload className="h-4 w-4" />}
                  >
                    Upload & Extract Resume
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Versions List */}
            <Card>
              <CardHeader>
                <CardTitle>Your Resume Versions ({resumes.length})</CardTitle>
                <CardDescription>
                  Switch versions to preview, download, or delete.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {resumesQuery.isLoading ? (
                  <LoadingState label="Loading your resumes..." />
                ) : resumes.length === 0 ? (
                  <EmptyState
                    icon={<FileText className="h-5 w-5" />}
                    title="No resumes uploaded yet"
                    description="Upload your first PDF or DOCX resume to inspect extracted skills and education."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {resumes.map((resume) => {
                      const isSelected = activeResume?.id === resume.id;
                      return (
                        <div
                          key={resume.id}
                          className={cn(
                            "rounded-xl border p-3 transition-colors",
                            isSelected
                              ? "border-accent-border bg-accent-soft/50"
                              : "border-border bg-canvas"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveResumeId(resume.id)}
                            className="w-full text-left cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-sm font-semibold text-ink">
                                {resume.title}
                              </span>
                              {resume.isPrimary ? (
                                <Badge variant="accent">Primary</Badge>
                              ) : null}
                            </div>
                            <p className="mt-1 truncate text-xs text-ink-muted">
                              {resume.fileName} ·{" "}
                              {formatFileSize(resume.fileSizeBytes)}
                            </p>
                          </button>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                            <Badge
                              variant={
                                resume.parseStatus === "SCANNED_PDF"
                                  ? "warning"
                                  : resume.isReviewed
                                    ? "success"
                                    : "neutral"
                              }
                            >
                              {resume.parseStatus === "SCANNED_PDF"
                                ? "Scanned PDF"
                                : resume.isReviewed
                                  ? "Reviewed"
                                  : "Parsed"}
                            </Badge>

                            <div className="flex items-center gap-1.5">
                              {!resume.isPrimary ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPrimaryMutation.mutate(resume.id)
                                  }
                                  title="Set as primary"
                                  aria-label={`Set ${resume.title} as primary`}
                                  className="rounded p-1 text-ink-muted hover:bg-surface hover:text-accent cursor-pointer"
                                >
                                  <Star className="h-3.5 w-3.5" />
                                </button>
                              ) : null}

                              <a
                                href={getResumeDownloadUrl(resume.id)}
                                title="Download original file"
                                aria-label={`Download ${resume.title}`}
                                className="rounded p-1 text-ink-muted hover:bg-surface hover:text-ink"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>

                              <button
                                type="button"
                                onClick={() => deleteMutation.mutate(resume.id)}
                                title="Delete resume"
                                aria-label={`Delete ${resume.title}`}
                                className="rounded p-1 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Preview & Edit Structured Resume Data */}
          <div className="lg:col-span-8">
            {!activeResume ? (
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title="Select or upload a resume to review"
                description="Once uploaded, Likely extracts name, education, graduation year, skills, experience, projects, and technologies into editable structured fields."
              />
            ) : (
              <form onSubmit={handleSaveReview} className="space-y-6">
                {activeResume.parseStatus === "SCANNED_PDF" ? (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-amber-200 bg-warning-soft p-4 text-xs text-warning"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        Scanned PDF detected — no selectable text found
                      </p>
                      <p className="mt-1">
                        Likely does not guess or invent skills. Upload a
                        text-based PDF or DOCX, or fill in your resume details
                        manually below and save.
                      </p>
                    </div>
                  </div>
                ) : null}

                {draftData.warnings.length > 0 &&
                activeResume.parseStatus !== "SCANNED_PDF" ? (
                  <div className="rounded-xl border border-border bg-surface-muted p-3.5 text-xs text-ink-secondary">
                    <p className="font-semibold text-ink">Parser notes:</p>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {draftData.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>Structured Resume Profile</CardTitle>
                        <CardDescription>
                          Review and edit any extracted details before saving.
                        </CardDescription>
                      </div>
                      {activeResume.isReviewed ? (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> Reviewed
                        </Badge>
                      ) : null}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Input
                        label="Resume version title"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                      <Input
                        label="Extracted name"
                        placeholder="Not detected"
                        value={draftData.name ?? ""}
                        onChange={(e) =>
                          setDraftData((prev) => ({
                            ...prev,
                            name: e.target.value || null
                          }))
                        }
                      />
                      <Input
                        label="Graduation year"
                        type="number"
                        placeholder="e.g. 2027"
                        value={
                          draftData.graduationYear !== null
                            ? String(draftData.graduationYear)
                            : ""
                        }
                        onChange={(e) =>
                          setDraftData((prev) => ({
                            ...prev,
                            graduationYear: e.target.value
                              ? Number(e.target.value)
                              : null
                          }))
                        }
                      />
                    </div>

                    <TagInput
                      label="Skills"
                      placeholder="Add skill"
                      values={draftData.skills}
                      suggestions={SKILL_SUGGESTIONS.slice(0, 6)}
                      maxItems={40}
                      onChange={(skills) =>
                        setDraftData((prev) => ({ ...prev, skills }))
                      }
                    />

                    <TagInput
                      label="Technologies"
                      placeholder="Add technology"
                      values={draftData.technologies}
                      maxItems={40}
                      onChange={(technologies) =>
                        setDraftData((prev) => ({ ...prev, technologies }))
                      }
                    />

                    {/* Education Entries */}
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-semibold text-ink">
                          Education ({draftData.education.length})
                        </h3>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDraftData((prev) => ({
                              ...prev,
                              education: [
                                ...prev.education,
                                {
                                  institution: "",
                                  degree: "",
                                  branch: "",
                                  graduationYear: null,
                                  cgpa: null
                                }
                              ]
                            }))
                          }
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Add education
                        </Button>
                      </div>

                      {draftData.education.map((edu, idx) => (
                        <div
                          key={idx}
                          className="grid gap-3 rounded-xl border border-border bg-canvas p-3 sm:grid-cols-4"
                        >
                          <Input
                            label="Institution"
                            value={edu.institution ?? ""}
                            onChange={(e) =>
                              updateEducation(idx, {
                                institution: e.target.value || null
                              })
                            }
                          />
                          <Input
                            label="Degree"
                            value={edu.degree ?? ""}
                            onChange={(e) =>
                              updateEducation(idx, {
                                degree: e.target.value || null
                              })
                            }
                          />
                          <Input
                            label="Branch"
                            value={edu.branch ?? ""}
                            onChange={(e) =>
                              updateEducation(idx, {
                                branch: e.target.value || null
                              })
                            }
                          />
                          <div className="flex items-end gap-2">
                            <Input
                              label="CGPA"
                              type="number"
                              step="0.01"
                              value={edu.cgpa !== null ? String(edu.cgpa) : ""}
                              onChange={(e) =>
                                updateEducation(idx, {
                                  cgpa: e.target.value
                                    ? Number(e.target.value)
                                    : null
                                })
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove education ${idx + 1}`}
                              onClick={() =>
                                setDraftData((prev) => ({
                                  ...prev,
                                  education: prev.education.filter(
                                    (_, i) => i !== idx
                                  )
                                }))
                              }
                              className="mb-1 rounded-lg p-2 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Experience Entries */}
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-semibold text-ink">
                          Experience ({draftData.experience.length})
                        </h3>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDraftData((prev) => ({
                              ...prev,
                              experience: [
                                ...prev.experience,
                                {
                                  role: "Intern",
                                  organization: "",
                                  duration: "",
                                  highlights: []
                                }
                              ]
                            }))
                          }
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Add experience
                        </Button>
                      </div>

                      {draftData.experience.map((exp, idx) => (
                        <div
                          key={idx}
                          className="grid gap-3 rounded-xl border border-border bg-canvas p-3 sm:grid-cols-3"
                        >
                          <Input
                            label="Role"
                            value={exp.role}
                            onChange={(e) =>
                              updateExperience(idx, { role: e.target.value })
                            }
                          />
                          <Input
                            label="Organization"
                            value={exp.organization ?? ""}
                            onChange={(e) =>
                              updateExperience(idx, {
                                organization: e.target.value || null
                              })
                            }
                          />
                          <div className="flex items-end gap-2">
                            <Input
                              label="Duration"
                              value={exp.duration ?? ""}
                              onChange={(e) =>
                                updateExperience(idx, {
                                  duration: e.target.value || null
                                })
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove experience ${idx + 1}`}
                              onClick={() =>
                                setDraftData((prev) => ({
                                  ...prev,
                                  experience: prev.experience.filter(
                                    (_, i) => i !== idx
                                  )
                                }))
                              }
                              className="mb-1 rounded-lg p-2 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Projects Entries */}
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-semibold text-ink">
                          Projects ({draftData.projects.length})
                        </h3>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDraftData((prev) => ({
                              ...prev,
                              projects: [
                                ...prev.projects,
                                {
                                  title: "Project",
                                  technologies: [],
                                  description: ""
                                }
                              ]
                            }))
                          }
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Add project
                        </Button>
                      </div>

                      {draftData.projects.map((proj, idx) => (
                        <div
                          key={idx}
                          className="space-y-3 rounded-xl border border-border bg-canvas p-3"
                        >
                          <div className="flex items-end gap-2">
                            <Input
                              label="Project title"
                              value={proj.title}
                              onChange={(e) =>
                                updateProject(idx, { title: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove project ${idx + 1}`}
                              onClick={() =>
                                setDraftData((prev) => ({
                                  ...prev,
                                  projects: prev.projects.filter(
                                    (_, i) => i !== idx
                                  )
                                }))
                              }
                              className="mb-1 rounded-lg p-2 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <Input
                            label="Description"
                            value={proj.description ?? ""}
                            onChange={(e) =>
                              updateProject(idx, {
                                description: e.target.value || null
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>

                    {/* Raw Extracted Text Inspector */}
                    {activeResume.extractedText ? (
                      <div className="border-t border-border pt-4">
                        <button
                          type="button"
                          onClick={() => setShowRawText((prev) => !prev)}
                          className="text-xs font-medium text-accent hover:underline cursor-pointer"
                        >
                          {showRawText
                            ? "Hide raw extracted text"
                            : "Inspect raw extracted text"}
                        </button>
                        {showRawText ? (
                          <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-border bg-canvas p-3 font-mono text-[11px] whitespace-pre-wrap text-ink-secondary">
                            {activeResume.extractedText}
                          </pre>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Save Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                        <input
                          type="checkbox"
                          checked={syncToProfile}
                          onChange={(e) => setSyncToProfile(e.target.checked)}
                          className="h-3.5 w-3.5 accent-accent"
                        />
                        <span>
                          Also sync reviewed skills & education to Student
                          Profile
                        </span>
                      </label>

                      <Button
                        type="submit"
                        variant="primary"
                        isLoading={saveReviewMutation.isPending}
                        leftIcon={<Save className="h-4 w-4" />}
                      >
                        Save Reviewed Resume
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
