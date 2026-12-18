import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { reportClientError } from "@/lib/errorTracker";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: ""
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "An unexpected UI error occurred."
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    reportClientError(error, `ErrorBoundary:${info.componentStack?.slice(0, 120) ?? ""}`);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: "" });
    window.location.assign("/");
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div
            role="alert"
            className="max-w-md w-full rounded-2xl border border-border bg-surface p-6 text-center shadow-xs"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-lg font-semibold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink/90 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Return to Likely
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
