import { hamburgerBtn, membersBtn, roomHeader, backdrop } from "./shared";

describe("shared styles", () => {
  it("hamburgerBtn has no background and no border", () => {
    expect(hamburgerBtn.background).toBe("none");
    expect(hamburgerBtn.border).toBe("none");
  });

  it("membersBtn uses marginLeft auto to push right", () => {
    expect(membersBtn.marginLeft).toBe("auto");
  });

  it("roomHeader uses flex layout with proper height", () => {
    expect(roomHeader.display).toBe("flex");
    expect(roomHeader.alignItems).toBe("center");
    expect(roomHeader.height).toBe("var(--panel-header-height)");
  });

  it("backdrop covers the full viewport", () => {
    expect(backdrop.position).toBe("fixed");
    expect(backdrop.inset).toBe(0);
    expect(backdrop.zIndex).toBe(100);
  });

  it("exports all expected style objects", () => {
    expect(hamburgerBtn).toBeDefined();
    expect(membersBtn).toBeDefined();
    expect(roomHeader).toBeDefined();
    expect(backdrop).toBeDefined();
  });
});
