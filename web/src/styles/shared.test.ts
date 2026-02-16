import { hamburgerBtn, membersBtn, roomHeader, backdrop } from "./shared";

describe("shared styles", () => {
  it("hamburgerBtn has no background", () => {
    expect(hamburgerBtn.background).toBe("none");
    expect(hamburgerBtn.border).toBe("none");
    expect(hamburgerBtn.cursor).toBe("pointer");
  });

  it("membersBtn has auto margin-left", () => {
    expect(membersBtn.marginLeft).toBe("auto");
    expect(membersBtn.background).toBe("none");
  });

  it("roomHeader has border-bottom", () => {
    expect(roomHeader.borderBottom).toBe("1px solid var(--border)");
    expect(roomHeader.display).toBe("flex");
    expect(roomHeader.alignItems).toBe("center");
  });

  it("backdrop has fixed position and z-index", () => {
    expect(backdrop.position).toBe("fixed");
    expect(backdrop.zIndex).toBe(100);
    expect(backdrop.inset).toBe(0);
  });
});
