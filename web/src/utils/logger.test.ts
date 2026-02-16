import { logError } from "./logger";

describe("logError", () => {
  it("calls console.error in dev mode", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    logError("test-context", new Error("boom"));

    expect(spy).toHaveBeenCalledWith("[test-context]", expect.any(Error));
    spy.mockRestore();
  });

  it("includes context prefix in the log", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    logError("MyHook.load", "network error");

    expect(spy).toHaveBeenCalledWith("[MyHook.load]", "network error");
    spy.mockRestore();
  });
});
