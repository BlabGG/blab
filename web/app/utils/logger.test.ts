import { logError } from "./logger";

describe("logError", () => {
  it("logs to console.error in DEV mode", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("TestContext", new Error("boom"));
    expect(spy).toHaveBeenCalledWith("[TestContext]", expect.any(Error));
    spy.mockRestore();
  });

  it("includes the context tag in the log", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("ws", "connection failed");
    expect(spy).toHaveBeenCalledWith("[ws]", "connection failed");
    spy.mockRestore();
  });
});
