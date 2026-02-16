import { render, screen, fireEvent } from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

function Bomb({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) throw new Error("Boom!");
  return <div>All good</div>;
}

beforeEach(() => {
  // Suppress React error boundary console output during tests
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("renders children when no error", () => {
    render(
      <ErrorBoundary>
        <div>Hello</div>
      </ErrorBoundary>,
    );
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("renders default fallback when child throws", () => {
    render(
      <ErrorBoundary>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByText("Boom!")).toBeInTheDocument();
    expect(screen.getByText("Try Again")).toBeInTheDocument();
  });

  it("renders custom fallback with error and reset callback", () => {
    render(
      <ErrorBoundary fallback={(error, reset) => (
        <div>
          <span>Custom: {error.message}</span>
          <button onClick={reset}>Reset</button>
        </div>
      )}>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Custom: Boom!")).toBeInTheDocument();
  });

  it("resets state and re-renders children when Try Again is clicked", () => {
    let shouldThrow = true;
    function ThrowOnce() {
      if (shouldThrow) throw new Error("Boom!");
      return <div>Recovered</div>;
    }

    render(
      <ErrorBoundary>
        <ThrowOnce />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();

    // Fix the component, then click Try Again
    shouldThrow = false;
    fireEvent.click(screen.getByText("Try Again"));

    expect(screen.getByText("Recovered")).toBeInTheDocument();
  });

  it("logs error to console.error", () => {
    render(
      <ErrorBoundary>
        <Bomb shouldThrow={true} />
      </ErrorBoundary>,
    );

    // console.error is called by React AND our componentDidCatch
    expect(console.error).toHaveBeenCalled();
    const calls = (console.error as ReturnType<typeof vi.fn>).mock.calls;
    const ourCall = calls.find((c: unknown[]) => c[0] === "[ErrorBoundary]");
    expect(ourCall).toBeDefined();
  });
});
