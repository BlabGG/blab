import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorBoundary, { isStaleFrontendBuildError } from "./ErrorBoundary";

function ThrowingChild({
  shouldThrow,
  error = new Error("Test explosion"),
}: {
  shouldThrow: boolean;
  error?: Error;
}) {
  if (shouldThrow) {
    throw error;
  }
  return <div>Child content</div>;
}

describe("ErrorBoundary", () => {
  // Suppress React's console.error for expected error boundary triggers
  const originalConsoleError = console.error;
  beforeEach(() => {
    console.error = vi.fn();
  });
  afterEach(() => {
    console.error = originalConsoleError;
  });

  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <div>Hello</div>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("renders error UI when a child throws", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByText("Test explosion")).toBeInTheDocument();
  });

  it("shows a Try Again button in error state", () => {
    render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("recovers when Try Again is clicked and child no longer throws", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowingChild shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();

    // Re-render with a non-throwing child before clicking Try Again
    rerender(
      <ErrorBoundary>
        <ThrowingChild shouldThrow={false} />
      </ErrorBoundary>,
    );

    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(screen.getByText("Child content")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
  });

  it("reloads the app when retrying a stale dynamic import error", async () => {
    const user = userEvent.setup();
    const onStaleBuildRetry = vi.fn();

    render(
      <ErrorBoundary onStaleBuildRetry={onStaleBuildRetry}>
        <ThrowingChild
          shouldThrow
          error={new TypeError(
            "Failed to fetch dynamically imported module: https://app.blab.gg/assets/VoiceRoomView-DDQcZIYD.js",
          )}
        />
      </ErrorBoundary>,
    );

    await user.click(screen.getByRole("button", { name: "Try Again" }));

    expect(onStaleBuildRetry).toHaveBeenCalledOnce();
  });

  it("recognizes common stale frontend build error messages", () => {
    expect(isStaleFrontendBuildError(new TypeError(
      "Failed to fetch dynamically imported module: /assets/VoiceRoomView.js",
    ))).toBe(true);
    expect(isStaleFrontendBuildError(new Error("Loading chunk 42 failed."))).toBe(true);
    expect(isStaleFrontendBuildError(new Error("Test explosion"))).toBe(false);
  });
});
