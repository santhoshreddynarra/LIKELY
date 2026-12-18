import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import { extractApiErrorMessage, registerAccount } from "@/lib/api";

interface RegisterErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  privacyConsentAccepted?: string;
  form?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_STRENGTH_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;

export function RegisterPage() {
  const navigate = useNavigate();
  const { setAccountCache } = useAuth();
  const { notify } = useToast();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [privacyConsentAccepted, setPrivacyConsentAccepted] = useState(false);
  const [aiProcessingConsent, setAiProcessingConsent] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<RegisterErrors>({});

  const validate = (): boolean => {
    const nextErrors: RegisterErrors = {};

    if (fullName.trim().length < 2) {
      nextErrors.fullName = "Please enter your full name (at least 2 characters).";
    }
    if (!EMAIL_RE.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address.";
    }
    if (!PASSWORD_STRENGTH_RE.test(password)) {
      nextErrors.password =
        "Password must be at least 8 characters and include a letter and a number.";
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }
    if (!privacyConsentAccepted) {
      nextErrors.privacyConsentAccepted =
        "Please accept the Privacy Policy and Terms of Service to register.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    setErrors({});

    try {
      const account = await registerAccount({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        privacyConsentAccepted: true,
        aiProcessingConsent
      });
      setAccountCache(account);
      notify({
        title: "Account created",
        description: "Let's personalize your eligibility and role preferences.",
        variant: "success"
      });
      navigate("/onboarding", { replace: true });
    } catch (err) {
      setErrors({
        form: extractApiErrorMessage(err, "Could not create your account.")
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-canvas px-4 py-10 text-ink">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Link to="/" className="focus-visible:rounded-lg">
            <LikelyWordmark size="lg" />
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Create your Likely account</CardTitle>
            <CardDescription>
              Start discovering Indian internships and fresher roles matched to
              your eligibility.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {errors.form ? (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger"
                >
                  {errors.form}
                </div>
              ) : null}

              <Input
                label="Full name"
                name="fullName"
                autoComplete="name"
                placeholder="e.g. Ananya Verma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                error={errors.fullName}
              />

              <Input
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@college.edu.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={errors.email}
              />

              <Input
                label="Password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 8 chars, 1 letter & 1 number"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                hint={!errors.password ? "Minimum 8 characters with letters and at least one number." : undefined}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="rounded p-1 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                }
              />

              <Input
                label="Confirm password"
                name="confirmPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={errors.confirmPassword}
              />

              <div className="space-y-2.5 rounded-xl border border-border bg-canvas p-3 text-xs text-ink-secondary">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyConsentAccepted}
                    onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-border-strong accent-accent"
                  />
                  <span>
                    I accept Likely&apos;s Privacy Policy and Terms of Service
                    and agree to private processing of my profile and uploaded
                    resumes for opportunity discovery.
                  </span>
                </label>
                {errors.privacyConsentAccepted ? (
                  <p className="text-xs font-medium text-danger" role="alert">
                    {errors.privacyConsentAccepted}
                  </p>
                ) : null}

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiProcessingConsent}
                    onChange={(e) => setAiProcessingConsent(e.target.checked)}
                    className="mt-0.5 rounded border-border-strong accent-accent"
                  />
                  <span>
                    Enable personalized resume parsing, eligibility scoring, and
                    role match insights (you can toggle or delete data anytime).
                  </span>
                </label>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isSubmitting}
                className="w-full"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Create account & continue
              </Button>
            </form>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink-secondary">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" />
              <span>
                Your session uses a secure HTTP-only cookie; passwords are never
                stored in plain text.
              </span>
            </div>

            <p className="mt-5 text-center text-xs text-ink-secondary">
              Already have an account?{" "}
              <Link
                to="/login"
                className="font-semibold text-accent hover:underline"
              >
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>

      <p className="mt-8 text-center text-xs text-ink-muted">
        Likely · Your next opportunity, found.
      </p>
    </div>
  );
}
