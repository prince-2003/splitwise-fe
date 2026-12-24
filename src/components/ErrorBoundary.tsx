import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { copyToClipboard } from "@/lib/clipboard";
import { exportDiagnosticLogs, logger } from "@/lib/logger";
import { reportError } from "@/lib/errorReporting";

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string | null;
  showDetails: boolean;
  copyStatus: "idle" | "copied" | "failed";
}

/**
 * Root React ErrorBoundary styled in the Ledger design system so unexpected
 * runtime exceptions never render a blank white screen.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    componentStack: null,
    showDetails: false,
    copyStatus: "idle",
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error("Unhandled render error", {
      error,
      componentStack: info.componentStack ?? undefined,
    });
    reportError(error, { componentStack: info.componentStack ?? undefined });
    this.setState({
      error,
      componentStack: info.componentStack ?? null,
    });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleCopyDiagnostics = async () => {
    const ok = await copyToClipboard(exportDiagnosticLogs());
    this.setState({ copyStatus: ok ? "copied" : "failed" });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { error, componentStack, showDetails, copyStatus } = this.state;
    const diagnosticText = [
      error ? `${error.name}: ${error.message}` : "Unknown error",
      error?.stack,
      componentStack ? `Component stack:${componentStack}` : null,
    ]
      .filter(Boolean)
      .join("\n\n");

    return (
      <div className="min-h-screen w-full bg-alabaster text-light-on-surface flex items-center justify-center p-4">
        <Card
          variant="elevated"
          padding="lg"
          role="alert"
          className="w-full max-w-md space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-coral-tint border border-coral/25 flex items-center justify-center shrink-0">
              <Icon name="error" size={20} className="text-on-coral-tint" />
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="text-title-lg font-bold text-light-on-surface">
                Something went wrong
              </h1>
              <p className="text-body-sm text-light-on-surface-muted">
                Splitr ran into an unexpected error. Your offline ledger and
                saved entries remain intact.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button variant="primary" onClick={this.handleReload}>
              <Icon name="refresh" size={16} />
              <span>Reload app</span>
            </Button>

            <button
              type="button"
              onClick={() =>
                this.setState((prev) => ({ showDetails: !prev.showDetails }))
              }
              aria-expanded={showDetails}
              className="min-h-tap px-3 rounded-full text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle inline-flex items-center gap-1.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <span>
                {showDetails ? "Hide diagnostic details" : "Diagnostic details"}
              </span>
              <Icon
                name={showDetails ? "expand_less" : "expand_more"}
                size={16}
              />
            </button>

            <button
              type="button"
              onClick={() => void this.handleCopyDiagnostics()}
              className="min-h-tap px-3 rounded-full text-label-sm font-semibold text-light-on-surface-muted hover:text-light-on-surface hover:bg-light-surface-subtle inline-flex items-center gap-1.5 cursor-pointer transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-obsidian"
            >
              <Icon name="content_copy" size={16} />
              <span>Copy diagnostics</span>
            </button>
          </div>

          <p role="status" aria-live="polite" className="text-body-sm text-light-on-surface-muted empty:hidden">
            {copyStatus === "copied"
              ? "Diagnostics copied. Secrets and emails are redacted."
              : copyStatus === "failed"
                ? "Couldn't access the clipboard. Open the details below to copy manually."
                : ""}
          </p>

          {showDetails && (
            <pre className="p-3 rounded-lg bg-alabaster border border-warm-stone text-xs font-mono text-light-on-surface-muted overflow-auto max-h-48 whitespace-pre-wrap break-words">
              {diagnosticText}
            </pre>
          )}
        </Card>
      </div>
    );
  }
}
