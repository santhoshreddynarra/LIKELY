import { useEffect, useState, type FormEvent } from "react";
import type { OpportunityType, WorkMode } from "@likely/shared";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Download, Save, Shield, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { TagInput } from "@/components/ui/TagInput";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import {
  BRANCH_OPTIONS,
  DEGREE_OPTIONS,
  GRAD_YEAR_OPTIONS,
  LOCATION_SUGGESTIONS,
  OPPORTUNITY_TYPE_OPTIONS,
  ROLE_SUGGESTIONS,
  SKILL_SUGGESTIONS,
  WORK_MODE_OPTIONS
} from "@/features/onboarding/options";
import {
  deleteAccount,
  exportAccountData,
  extractApiErrorMessage,
  updatePrivacyConsent,
  updateStudentProfile
} from "@/lib/api";
import { cn } from "@/lib/cn";

interface ProfileErrors {
  fullName?: string;
  cgpa?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  form?: string;
}

function isValidOptionalUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function ProfilePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, profile, preference, setAccountCache, refreshAccount } = useAuth();
  const { notify } = useToast();

  const [aiConsent, setAiConsent] = useState(user?.aiProcessingConsent ?? true);
  const [isUpdatingPrivacy, setIsUpdatingPrivacy] = useState(false);
  const [isExportingData, setIsExportingData] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [collegeName, setCollegeName] = useState(profile?.collegeName ?? "");
  const [degree, setDegree] = useState(profile?.degree ?? "");
  const [branch, setBranch] = useState(profile?.branch ?? "");
  const [graduationYear, setGraduationYear] = useState(
    profile?.graduationYear ? String(profile.graduationYear) : ""
  );
  const [cgpa, setCgpa] = useState(
    profile?.cgpa !== null && profile?.cgpa !== undefined
      ? String(profile.cgpa)
      : ""
  );
  const [activeBacklogs, setActiveBacklogs] = useState(
    String(profile?.activeBacklogs ?? 0)
  );
  const [city, setCity] = useState(profile?.city ?? "");
  const [skills, setSkills] = useState<string[]>(profile?.skills ?? []);
  const [linkedinUrl, setLinkedinUrl] = useState(profile?.linkedinUrl ?? "");
  const [githubUrl, setGithubUrl] = useState(profile?.githubUrl ?? "");
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolioUrl ?? "");

  const [preferredRoles, setPreferredRoles] = useState<string[]>(
    preference?.preferredRoles ?? []
  );
  const [preferredLocations, setPreferredLocations] = useState<string[]>(
    preference?.preferredLocations ?? []
  );
  const [preferredTypes, setPreferredTypes] = useState<OpportunityType[]>(
    preference?.preferredTypes ?? []
  );
  const [preferredWorkModes, setPreferredWorkModes] = useState<WorkMode[]>(
    preference?.preferredWorkModes ?? []
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<ProfileErrors>({});

  useEffect(() => {
    if (user?.fullName) setFullName(user.fullName);
    if (user?.aiProcessingConsent !== undefined) {
      setAiConsent(user.aiProcessingConsent);
    }
    if (profile) {
      setCollegeName(profile.collegeName ?? "");
      setDegree(profile.degree ?? "");
      setBranch(profile.branch ?? "");
      setGraduationYear(
        profile.graduationYear ? String(profile.graduationYear) : ""
      );
      setCgpa(
        profile.cgpa !== null && profile.cgpa !== undefined
          ? String(profile.cgpa)
          : ""
      );
      setActiveBacklogs(String(profile.activeBacklogs ?? 0));
      setCity(profile.city ?? "");
      setSkills(profile.skills ?? []);
      setLinkedinUrl(profile.linkedinUrl ?? "");
      setGithubUrl(profile.githubUrl ?? "");
      setPortfolioUrl(profile.portfolioUrl ?? "");
    }
    if (preference) {
      setPreferredRoles(preference.preferredRoles ?? []);
      setPreferredLocations(preference.preferredLocations ?? []);
      setPreferredTypes(preference.preferredTypes ?? []);
      setPreferredWorkModes(preference.preferredWorkModes ?? []);
    }
  }, [user, profile, preference]);

  const toggleType = (value: OpportunityType) => {
    setPreferredTypes((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const toggleWorkMode = (value: WorkMode) => {
    setPreferredWorkModes((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    );
  };

  const validate = (): boolean => {
    const next: ProfileErrors = {};
    if (fullName.trim().length < 2) {
      next.fullName = "Full name must be at least 2 characters.";
    }
    if (cgpa.trim()) {
      const num = Number(cgpa);
      if (Number.isNaN(num) || num < 0 || num > 10) {
        next.cgpa = "CGPA must be between 0 and 10.";
      }
    }
    if (!isValidOptionalUrl(linkedinUrl)) {
      next.linkedinUrl = "Enter a valid URL starting with https://";
    }
    if (!isValidOptionalUrl(githubUrl)) {
      next.githubUrl = "Enter a valid URL starting with https://";
    }
    if (!isValidOptionalUrl(portfolioUrl)) {
      next.portfolioUrl = "Enter a valid URL starting with https://";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    setIsSaving(true);
    setErrors({});

    try {
      const updated = await updateStudentProfile({
        fullName: fullName.trim(),
        collegeName: collegeName.trim() || null,
        degree: degree.trim() || null,
        branch: branch.trim() || null,
        graduationYear: graduationYear ? Number(graduationYear) : null,
        cgpa: cgpa.trim() ? Number(cgpa) : null,
        activeBacklogs: Number(activeBacklogs || 0),
        city: city.trim() || null,
        skills,
        linkedinUrl: linkedinUrl.trim() || null,
        githubUrl: githubUrl.trim() || null,
        portfolioUrl: portfolioUrl.trim() || null,
        preferredRoles,
        preferredLocations,
        preferredTypes,
        preferredWorkModes,
        onboardingCompleted: true
      });
      setAccountCache(updated);
      void queryClient.invalidateQueries({ queryKey: ["recommended-matches"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs-discovery"] });
      void queryClient.invalidateQueries({ queryKey: ["job-detail"] });
      notify({
        title: "Profile updated",
        description: "Your academic details and preferences have been saved.",
        variant: "success"
      });
      navigate("/dashboard");
    } catch (err) {
      setErrors({
        form: extractApiErrorMessage(err, "Could not update your profile.")
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to dashboard
            </Link>
            <h1 className="mt-2 font-display text-2xl font-bold text-ink">
              Student Profile & Preferences
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Update your academic context, skipped onboarding fields, and role
              preferences anytime.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {errors.form ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              {errors.form}
            </div>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Identity & Education</CardTitle>
              <CardDescription>
                Core student details used for eligibility checks.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Full name"
                  name="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  error={errors.fullName}
                />
                <Input
                  label="College / University"
                  name="collegeName"
                  placeholder="e.g. NIT Surathkal"
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="profile-degree"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Degree
                  </label>
                  <select
                    id="profile-degree"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                  >
                    <option value="">Select degree</option>
                    {DEGREE_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="profile-branch"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Branch
                  </label>
                  <select
                    id="profile-branch"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                  >
                    <option value="">Select branch</option>
                    {BRANCH_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="profile-grad-year"
                    className="mb-1.5 block text-xs font-medium text-ink"
                  >
                    Graduation Year
                  </label>
                  <select
                    id="profile-grad-year"
                    value={graduationYear}
                    onChange={(e) => setGraduationYear(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                  >
                    <option value="">Select year</option>
                    {GRAD_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={String(yr)}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Current CGPA (optional)"
                  name="cgpa"
                  type="number"
                  step="0.01"
                  value={cgpa}
                  onChange={(e) => setCgpa(e.target.value)}
                  error={errors.cgpa}
                />
                <Input
                  label="Active backlogs"
                  name="activeBacklogs"
                  type="number"
                  min="0"
                  max="20"
                  value={activeBacklogs}
                  onChange={(e) => setActiveBacklogs(e.target.value)}
                />
                <Input
                  label="Current city"
                  name="city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Career Preferences & Skills</CardTitle>
              <CardDescription>
                Customize opportunity types, target roles, cities, work modes,
                and skills.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <p className="mb-2 text-xs font-medium text-ink">
                  Internship / Full-time preference
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {OPPORTUNITY_TYPE_OPTIONS.map((opt) => {
                    const active = preferredTypes.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleType(opt.value)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-colors cursor-pointer",
                          active
                            ? "border-accent bg-accent-soft/70"
                            : "border-border bg-canvas hover:border-border-strong"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-ink">
                            {opt.label}
                          </span>
                          {active ? (
                            <CheckCircle2 className="h-4 w-4 text-accent" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-ink">Work mode</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {WORK_MODE_OPTIONS.map((mode) => {
                    const active = preferredWorkModes.includes(mode.value);
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        onClick={() => toggleWorkMode(mode.value)}
                        className={cn(
                          "rounded-xl border p-3 text-left transition-colors cursor-pointer",
                          active
                            ? "border-accent bg-accent-soft/70"
                            : "border-border bg-canvas hover:border-border-strong"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-ink">
                            {mode.label}
                          </span>
                          {active ? (
                            <CheckCircle2 className="h-4 w-4 text-accent" />
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <TagInput
                label="Preferred roles"
                placeholder="e.g. Backend Engineer"
                values={preferredRoles}
                suggestions={ROLE_SUGGESTIONS}
                onChange={setPreferredRoles}
              />

              <TagInput
                label="Preferred locations"
                placeholder="e.g. Bengaluru"
                values={preferredLocations}
                suggestions={LOCATION_SUGGESTIONS}
                onChange={setPreferredLocations}
              />

              <TagInput
                label="Technical skills"
                placeholder="e.g. TypeScript"
                values={skills}
                suggestions={SKILL_SUGGESTIONS}
                maxItems={30}
                onChange={setSkills}
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="GitHub URL"
                  name="githubUrl"
                  placeholder="https://github.com/..."
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  error={errors.githubUrl}
                />
                <Input
                  label="LinkedIn URL"
                  name="linkedinUrl"
                  placeholder="https://linkedin.com/in/..."
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  error={errors.linkedinUrl}
                />
                <Input
                  label="Portfolio URL"
                  name="portfolioUrl"
                  placeholder="https://..."
                  value={portfolioUrl}
                  onChange={(e) => setPortfolioUrl(e.target.value)}
                  error={errors.portfolioUrl}
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-border pt-4">
                <Link to="/dashboard">
                  <Button type="button" variant="outline">
                    Cancel
                  </Button>
                </Link>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSaving}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  Save Profile Changes
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>

        {/* Privacy, Consent & Data Controls (DPDP / Beta Readiness) */}
        <Card className="mt-6">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent" aria-hidden="true" />
              <CardTitle>Privacy, Consent & Account Data</CardTitle>
            </div>
            <CardDescription>
              Manage how Likely processes your profile and resume data, export
              a copy of your records, or permanently delete your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-ink">
                  Automated resume parsing &amp; opportunity matching
                </p>
                <p className="text-xs text-ink-secondary">
                  Policy version:{" "}
                  <span className="font-mono">
                    {user?.privacyPolicyVersion ?? "2026-12-18"}
                  </span>{" "}
                  · Consent recorded:{" "}
                  {user?.privacyConsentAt
                    ? new Date(user.privacyConsentAt).toLocaleDateString("en-IN")
                    : "Active"}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isUpdatingPrivacy}
                onClick={async () => {
                  setIsUpdatingPrivacy(true);
                  const nextValue = !aiConsent;
                  try {
                    const updated = await updatePrivacyConsent({
                      aiProcessingConsent: nextValue,
                      acceptLatestPolicy: true
                    });
                    setAiConsent(updated.aiProcessingConsent);
                    await refreshAccount();
                    notify({
                      title: "Privacy preference updated",
                      description: updated.aiProcessingConsent
                        ? "Resume parsing and automated match scoring enabled."
                        : "Automated resume processing paused.",
                      variant: "success"
                    });
                  } catch (err) {
                    notify({
                      title: "Could not update consent preference",
                      description: extractApiErrorMessage(err),
                      variant: "error"
                    });
                  } finally {
                    setIsUpdatingPrivacy(false);
                  }
                }}
              >
                {aiConsent ? "Matching enabled (Pause)" : "Matching paused (Enable)"}
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
              <div>
                <p className="text-sm font-semibold text-ink">
                  Download personal data export
                </p>
                <p className="text-xs text-ink-secondary">
                  Export your account details, parsed resume JSON, saved
                  searches, and application history in JSON format.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                isLoading={isExportingData}
                leftIcon={<Download className="h-4 w-4" />}
                onClick={async () => {
                  setIsExportingData(true);
                  try {
                    const data = await exportAccountData();
                    const blob = new Blob([JSON.stringify(data, null, 2)], {
                      type: "application/json"
                    });
                    const url = URL.createObjectURL(blob);
                    const anchor = document.createElement("a");
                    anchor.href = url;
                    anchor.download = `likely-data-export-${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(anchor);
                    anchor.click();
                    anchor.remove();
                    URL.revokeObjectURL(url);
                    notify({
                      title: "Data export downloaded",
                      description: "Your Likely account archive has been prepared.",
                      variant: "success"
                    });
                  } catch (err) {
                    notify({
                      title: "Failed to export account data",
                      description: extractApiErrorMessage(err),
                      variant: "error"
                    });
                  } finally {
                    setIsExportingData(false);
                  }
                }}
              >
                Export my data
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-danger-soft/50 p-4">
              <div>
                <p className="text-sm font-semibold text-danger">
                  Delete account permanently
                </p>
                <p className="text-xs text-ink-secondary">
                  Immediately deletes your profile, private resume files,
                  saved alerts, and assisted application records. This action
                  cannot be undone.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="danger"
                leftIcon={<Trash2 className="h-4 w-4" />}
                onClick={() => setDeleteModalOpen(true)}
              >
                Delete account
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>

      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Confirm permanent account deletion"
        description="All uploaded resumes in private storage, profile data, alerts, and tracked applications will be erased immediately."
      >
        <div className="space-y-4">
          <Input
            label='Type "DELETE" to confirm'
            placeholder="DELETE"
            value={deletePhrase}
            onChange={(e) => setDeletePhrase(e.target.value)}
          />
          <Input
            label="Confirm your password"
            type="password"
            placeholder="Enter account password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={deletePhrase.trim() !== "DELETE" || isDeletingAccount}
              isLoading={isDeletingAccount}
              onClick={async () => {
                setIsDeletingAccount(true);
                try {
                  await deleteAccount({
                    confirmationText: "DELETE",
                    ...(deletePassword ? { password: deletePassword } : {})
                  });
                  setAccountCache(null);
                  queryClient.clear();
                  setDeleteModalOpen(false);
                  notify({
                    title: "Account deleted",
                    description: "Your profile and private resume files have been removed.",
                    variant: "info"
                  });
                  navigate("/", { replace: true });
                } catch (err) {
                  notify({
                    title: "Account deletion failed",
                    description: extractApiErrorMessage(err),
                    variant: "error"
                  });
                } finally {
                  setIsDeletingAccount(false);
                }
              }}
            >
              Permanently Delete Account
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
