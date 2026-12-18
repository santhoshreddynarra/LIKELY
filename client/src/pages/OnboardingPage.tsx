import { useEffect, useState } from "react";
import type {
  OpportunityType,
  UpdateProfileAndOnboardingRequest,
  WorkMode
} from "@likely/shared";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  SkipForward
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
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
import { extractApiErrorMessage, updateStudentProfile } from "@/lib/api";
import { cn } from "@/lib/cn";

const STEPS = [
  { number: 1, title: "Education", subtitle: "College & batch" },
  { number: 2, title: "Preferences", subtitle: "Roles & work mode" },
  { number: 3, title: "Skills & Cities", subtitle: "Stack & locations" },
  { number: 4, title: "Optional & Review", subtitle: "Finish setup" }
] as const;

interface StepErrors {
  collegeName?: string;
  degree?: string;
  branch?: string;
  graduationYear?: string;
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

export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, profile, preference, setAccountCache } = useAuth();
  const { notify } = useToast();

  const [step, setStep] = useState<number>(() =>
    Math.min(4, Math.max(1, user?.onboardingStep ?? 1))
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<StepErrors>({});

  // Step 1 fields
  const [collegeName, setCollegeName] = useState(profile?.collegeName ?? "");
  const [degree, setDegree] = useState(profile?.degree ?? "B.Tech");
  const [branch, setBranch] = useState(profile?.branch ?? "CSE");
  const [graduationYear, setGraduationYear] = useState<string>(
    profile?.graduationYear ? String(profile.graduationYear) : "2027"
  );

  // Step 2 fields
  const [preferredTypes, setPreferredTypes] = useState<OpportunityType[]>(
    preference?.preferredTypes ?? ["INTERNSHIP"]
  );
  const [preferredRoles, setPreferredRoles] = useState<string[]>(
    preference?.preferredRoles ?? []
  );
  const [preferredWorkModes, setPreferredWorkModes] = useState<WorkMode[]>(
    preference?.preferredWorkModes ?? []
  );

  // Step 3 fields
  const [preferredLocations, setPreferredLocations] = useState<string[]>(
    preference?.preferredLocations ?? []
  );
  const [skills, setSkills] = useState<string[]>(profile?.skills ?? []);

  // Step 4 optional fields
  const [cgpa, setCgpa] = useState(
    profile?.cgpa !== null && profile?.cgpa !== undefined
      ? String(profile.cgpa)
      : ""
  );
  const [activeBacklogs, setActiveBacklogs] = useState(
    String(profile?.activeBacklogs ?? 0)
  );
  const [city, setCity] = useState(profile?.city ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(profile?.linkedinUrl ?? "");
  const [githubUrl, setGithubUrl] = useState(profile?.githubUrl ?? "");
  const [portfolioUrl, setPortfolioUrl] = useState(profile?.portfolioUrl ?? "");

  useEffect(() => {
    if (!profile && !preference) return;
    if (profile?.collegeName && !collegeName) setCollegeName(profile.collegeName);
    if (profile?.degree) setDegree(profile.degree);
    if (profile?.branch) setBranch(profile.branch);
    if (profile?.graduationYear) setGraduationYear(String(profile.graduationYear));
    if (profile?.skills?.length && skills.length === 0) setSkills(profile.skills);
    if (preference?.preferredRoles?.length && preferredRoles.length === 0) {
      setPreferredRoles(preference.preferredRoles);
    }
    if (preference?.preferredLocations?.length && preferredLocations.length === 0) {
      setPreferredLocations(preference.preferredLocations);
    }
    if (preference?.preferredTypes?.length) {
      setPreferredTypes(preference.preferredTypes);
    }
    if (preference?.preferredWorkModes?.length) {
      setPreferredWorkModes(preference.preferredWorkModes);
    }
  }, [profile, preference]);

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

  const validateStep1 = (): boolean => {
    const next: StepErrors = {};
    if (!collegeName.trim()) {
      next.collegeName =
        "Enter your college/university name or click Skip for now.";
    }
    if (!degree.trim()) {
      next.degree = "Select or enter your degree.";
    }
    if (!branch.trim()) {
      next.branch = "Select or enter your branch.";
    }
    const yr = Number(graduationYear);
    if (!Number.isInteger(yr) || yr < 2020 || yr > 2035) {
      next.graduationYear = "Choose a graduation year between 2020 and 2035.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const validateStep4 = (): boolean => {
    const next: StepErrors = {};
    if (cgpa.trim()) {
      const parsedCgpa = Number(cgpa);
      if (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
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

  const persistProgress = async (
    payload: UpdateProfileAndOnboardingRequest,
    nextStep?: number,
    finish = false
  ) => {
    setIsSaving(true);
    setErrors({});
    try {
      const updated = await updateStudentProfile(payload);
      setAccountCache(updated);
      if (finish) {
        notify({
          title: "Onboarding complete",
          description: "Your student workspace is ready.",
          variant: "success"
        });
        navigate("/dashboard", { replace: true });
      } else if (nextStep) {
        setStep(nextStep);
      }
    } catch (err) {
      setErrors({
        form: extractApiErrorMessage(err, "Could not save onboarding progress.")
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveStep = async () => {
    if (step === 1) {
      if (!validateStep1()) return;
      await persistProgress(
        {
          collegeName: collegeName.trim(),
          degree: degree.trim(),
          branch: branch.trim(),
          graduationYear: Number(graduationYear),
          onboardingStep: 2
        },
        2
      );
      return;
    }

    if (step === 2) {
      await persistProgress(
        {
          preferredTypes,
          preferredRoles,
          preferredWorkModes,
          onboardingStep: 3
        },
        3
      );
      return;
    }

    if (step === 3) {
      await persistProgress(
        {
          preferredLocations,
          skills,
          onboardingStep: 4
        },
        4
      );
      return;
    }

    if (!validateStep4()) return;
    await persistProgress(
      {
        collegeName: collegeName.trim() || null,
        degree: degree.trim() || null,
        branch: branch.trim() || null,
        graduationYear: graduationYear ? Number(graduationYear) : null,
        preferredTypes,
        preferredRoles,
        preferredWorkModes,
        preferredLocations,
        skills,
        cgpa: cgpa.trim() ? Number(cgpa) : null,
        activeBacklogs: Number(activeBacklogs || 0),
        city: city.trim() || null,
        linkedinUrl: linkedinUrl.trim() || null,
        githubUrl: githubUrl.trim() || null,
        portfolioUrl: portfolioUrl.trim() || null,
        onboardingStep: 4,
        onboardingCompleted: true
      },
      undefined,
      true
    );
  };

  const handleSkipStep = async () => {
    if (step < 4) {
      const nextStep = step + 1;
      await persistProgress({ onboardingStep: nextStep }, nextStep);
    } else {
      await persistProgress(
        {
          onboardingStep: 4,
          onboardingCompleted: true
        },
        undefined,
        true
      );
    }
  };

  const progressPercent = Math.round((step / STEPS.length) * 100);

  return (
    <div className="min-h-screen bg-canvas px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/" className="focus-visible:rounded-lg">
            <LikelyWordmark size="md" />
          </Link>
          <span className="text-xs font-medium text-ink-secondary">
            Signed in as <strong className="text-ink">{user?.fullName}</strong>
          </span>
        </div>

        {/* Progress Indicator */}
        <div className="mb-6 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-ink">
              Step {step} of {STEPS.length}
            </span>
            <span className="font-mono text-accent">{progressPercent}% complete</span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Onboarding progress"
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-accent transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STEPS.map((item) => {
              const isCurrent = item.number === step;
              const isPast = item.number < step;
              return (
                <li key={item.number}>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.number <= step) {
                        setErrors({});
                        setStep(item.number);
                      }
                    }}
                    disabled={item.number > step}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                      isCurrent
                        ? "border-accent-border bg-accent-soft text-accent"
                        : isPast
                          ? "border-border bg-canvas text-ink hover:border-border-strong cursor-pointer"
                          : "border-border bg-surface text-ink-muted opacity-75"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold",
                        isCurrent
                          ? "bg-accent text-white"
                          : isPast
                            ? "bg-success-soft text-success"
                            : "bg-surface-muted text-ink-muted"
                      )}
                    >
                      {isPast ? <Check className="h-3 w-3" /> : item.number}
                    </span>
                    <span className="min-w-0 truncate">
                      <span className="block truncate font-semibold">
                        {item.title}
                      </span>
                      <span className="block truncate text-[10px] opacity-80">
                        {item.subtitle}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Step Content */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <Badge variant={step === 1 ? "accent" : "neutral"}>
                {step === 1 ? "Core Academic Details" : "Optional — Skippable"}
              </Badge>
              <button
                type="button"
                onClick={handleSkipStep}
                disabled={isSaving}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>{step === 4 ? "Skip & go to dashboard" : "Skip this step"}</span>
              </button>
            </div>

            <CardTitle className="mt-2 text-xl">
              {step === 1 && "Tell us about your college & batch"}
              {step === 2 && "What kind of opportunities are you looking for?"}
              {step === 3 && "Preferred locations & technical skills"}
              {step === 4 && "Optional academic details & review"}
            </CardTitle>

            <CardDescription>
              {step === 1 &&
                "Used to check college batch, degree, and branch eligibility automatically."}
              {step === 2 &&
                "Pick internships, fresher jobs, target roles, and work modes. You can skip and edit anytime."}
              {step === 3 &&
                "Add cities across India and technical skills from your projects or coursework."}
              {step === 4 &&
                "Add optional CGPA or portfolio links if you want, or finish directly."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {errors.form ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger"
              >
                {errors.form}
              </div>
            ) : null}

            {step === 1 ? (
              <div className="space-y-4">
                <Input
                  label="College / University"
                  name="collegeName"
                  placeholder="e.g. NIT Surathkal, VIT Vellore, Delhi University"
                  value={collegeName}
                  onChange={(e) => setCollegeName(e.target.value)}
                  error={errors.collegeName}
                />

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="onboarding-degree"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Degree
                    </label>
                    <select
                      id="onboarding-degree"
                      value={degree}
                      onChange={(e) => setDegree(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                    >
                      {DEGREE_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                    {errors.degree ? (
                      <p className="mt-1 text-xs text-danger">{errors.degree}</p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-branch"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Branch / Stream
                    </label>
                    <select
                      id="onboarding-branch"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                    >
                      {BRANCH_OPTIONS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                    {errors.branch ? (
                      <p className="mt-1 text-xs text-danger">{errors.branch}</p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-grad-year"
                      className="mb-1.5 block text-xs font-medium text-ink"
                    >
                      Graduation Year
                    </label>
                    <select
                      id="onboarding-grad-year"
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-accent"
                    >
                      {GRAD_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={String(yr)}>
                          {yr}
                        </option>
                      ))}
                    </select>
                    {errors.graduationYear ? (
                      <p className="mt-1 text-xs text-danger">
                        {errors.graduationYear}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-6">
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
                            "rounded-xl border p-3.5 text-left transition-colors cursor-pointer",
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
                          <p className="mt-1 text-xs text-ink-secondary">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <TagInput
                  label="Preferred roles"
                  hint="Add roles you want to target (press Enter or select suggestions)."
                  placeholder="e.g. Backend Engineer"
                  values={preferredRoles}
                  suggestions={ROLE_SUGGESTIONS}
                  onChange={setPreferredRoles}
                />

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
                          <p className="mt-1 text-xs text-ink-secondary">
                            {mode.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            {step === 3 ? (
              <div className="space-y-6">
                <TagInput
                  label="Preferred locations"
                  hint="Add Indian cities or Remote (India)."
                  placeholder="e.g. Bengaluru"
                  values={preferredLocations}
                  suggestions={LOCATION_SUGGESTIONS}
                  onChange={setPreferredLocations}
                />

                <TagInput
                  label="Technical skills"
                  hint="Languages, frameworks, databases, and tools you work with."
                  placeholder="e.g. TypeScript"
                  values={skills}
                  suggestions={SKILL_SUGGESTIONS}
                  maxItems={30}
                  onChange={setSkills}
                />
              </div>
            ) : null}

            {step === 4 ? (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label="Current CGPA (optional)"
                    name="cgpa"
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    placeholder="e.g. 8.2"
                    value={cgpa}
                    onChange={(e) => setCgpa(e.target.value)}
                    error={errors.cgpa}
                  />
                  <Input
                    label="Active backlogs (optional)"
                    name="activeBacklogs"
                    type="number"
                    min="0"
                    max="20"
                    value={activeBacklogs}
                    onChange={(e) => setActiveBacklogs(e.target.value)}
                  />
                  <Input
                    label="Current city (optional)"
                    name="city"
                    placeholder="e.g. Pune"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Input
                    label="GitHub URL (optional)"
                    name="githubUrl"
                    placeholder="https://github.com/..."
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    error={errors.githubUrl}
                  />
                  <Input
                    label="LinkedIn URL (optional)"
                    name="linkedinUrl"
                    placeholder="https://linkedin.com/in/..."
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    error={errors.linkedinUrl}
                  />
                  <Input
                    label="Portfolio URL (optional)"
                    name="portfolioUrl"
                    placeholder="https://..."
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    error={errors.portfolioUrl}
                  />
                </div>

                <div className="rounded-xl border border-border bg-canvas p-4 text-xs">
                  <p className="font-semibold text-ink">Onboarding summary</p>
                  <dl className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <div>
                      <dt className="text-ink-muted">Education</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {collegeName.trim()
                          ? `${collegeName} · ${degree} ${branch} (${graduationYear})`
                          : "Skipped for now"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Opportunity types</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {preferredTypes.length > 0
                          ? preferredTypes
                              .map((t) =>
                                t === "INTERNSHIP" ? "Internships" : "Fresher Jobs"
                              )
                              .join(", ")
                          : "Skipped for now"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Preferred roles</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {preferredRoles.length > 0
                          ? preferredRoles.join(", ")
                          : "Skipped for now"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Technical skills</dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {skills.length > 0 ? skills.join(", ") : "Skipped for now"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            ) : null}

            {/* Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div>
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setErrors({});
                      setStep((prev) => Math.max(1, prev - 1));
                    }}
                    disabled={isSaving}
                    leftIcon={<ArrowLeft className="h-4 w-4" />}
                  >
                    Back
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleSkipStep}
                  disabled={isSaving}
                >
                  {step === 4 ? "Skip & Finish" : "Skip for now"}
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  isLoading={isSaving}
                  onClick={handleSaveStep}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {step === 4 ? "Complete Onboarding" : "Save & Continue"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
