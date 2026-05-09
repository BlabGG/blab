import { Component } from "react";
import type { ReactNode, ErrorInfo } from "react";

interface Props {
  children: ReactNode;
  onStaleBuildRetry?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info);
  }

  private handleTryAgain = () => {
    if (isStaleFrontendBuildError(this.state.error)) {
      (this.props.onStaleBuildRetry ?? reloadPage)();
      return;
    }

    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={styles.container}>
          <h2 style={styles.title}>Something went wrong</h2>
          <p style={styles.message}>{this.state.error?.message}</p>
          <button
            onClick={this.handleTryAgain}
            style={styles.button}
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const staleFrontendBuildErrorPatterns = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /loading chunk \S+ failed/i,
  /chunkloaderror/i,
];

export function isStaleFrontendBuildError(error: unknown): boolean {
  if (!error) return false;

  const text = error instanceof Error
    ? `${error.name} ${error.message}`
    : String(error);

  return staleFrontendBuildErrorPatterns.some((pattern) => pattern.test(text));
}

function reloadPage() {
  window.location.reload();
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: 700,
    color: "var(--text-strong)",
  },
  message: {
    fontSize: 14,
    color: "var(--text-muted)",
    textAlign: "center",
    maxWidth: 400,
  },
  button: {
    background: "var(--accent)",
    color: "white",
    border: "1px solid transparent",
    padding: "9px 20px",
    borderRadius: "var(--radius-sm)",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
};
