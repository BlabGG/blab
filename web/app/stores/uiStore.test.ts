import {
  LEFT_SIDEBAR_DEFAULT_WIDTH,
  LEFT_SIDEBAR_MAX_WIDTH,
  LEFT_SIDEBAR_MIN_WIDTH,
  useUIStore,
} from "./uiStore";

describe("uiStore sidebar width", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUIStore.setState({ leftSidebarWidth: LEFT_SIDEBAR_DEFAULT_WIDTH });
  });

  it("saves the left sidebar width to device storage", () => {
    useUIStore.getState().setLeftSidebarWidth(312);

    expect(useUIStore.getState().leftSidebarWidth).toBe(312);
    expect(window.localStorage.getItem("blab_left_sidebar_width")).toBe("312");
  });

  it("clamps the left sidebar width to supported bounds", () => {
    useUIStore.getState().setLeftSidebarWidth(LEFT_SIDEBAR_MIN_WIDTH - 20);
    expect(useUIStore.getState().leftSidebarWidth).toBe(LEFT_SIDEBAR_MIN_WIDTH);
    expect(window.localStorage.getItem("blab_left_sidebar_width")).toBe(String(LEFT_SIDEBAR_MIN_WIDTH));

    useUIStore.getState().setLeftSidebarWidth(LEFT_SIDEBAR_MAX_WIDTH + 20);
    expect(useUIStore.getState().leftSidebarWidth).toBe(LEFT_SIDEBAR_MAX_WIDTH);
    expect(window.localStorage.getItem("blab_left_sidebar_width")).toBe(String(LEFT_SIDEBAR_MAX_WIDTH));
  });
});
