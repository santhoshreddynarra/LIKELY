import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LikelyWordmark } from "@/components/brand/LikelyWordmark";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/features/auth/AuthContext";
import { extractApiErrorMessage, loginAccount } from "@/lib/api";

interface LoginErrors {
  email?: string;
  password?: string;
  form?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAccountCache } = useAuth();
  const { notify } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});

  const validate = (): boolean => {
    const nextErrors: LoginErrors = {};

    if (!EMAIL_RE.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address.";
    }
    if (!password) {
      nextErrors.password = "Please enter your password.";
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
      const account = await loginAccount({
        email: email.trim().toLowerCase(),
        password
      });
      setAccountCache(account);
      notify({
        title: "Signed in",
        description: `Welcome back, ${account.user.fullName}.`,
        variant: "success"
      });

      const fromPath = (location.state as { from?: string } | null)?.from;
      if (!account.user.onboardingCompleted) {
        navigate("/onboarding", { replace: true });
      } else if (fromPath && fromPath !== "/login" && fromPath !== "/register") {
        navigate(fromPath, { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    } catch (err) {
      setErrors({
        form: extractApiErrorMessage(err, "Invalid email or password.")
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
            <CardTitle className="text-xl">Sign in to Likely</CardTitle>
            <CardDescription>
              Access your personalized student dashboard and onboarding profile.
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
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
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

              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isSubmitting}
                className="w-full"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Sign in
              </Button>
            </form>

            <p className="mt-5 text-center text-xs text-ink-secondary">
              New to Likely?{" "}
              <Link
                to="/register"
                className="font-semibold text-accent hover:underline"
              >
                Create a student account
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
