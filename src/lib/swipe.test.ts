import { describe, expect, it } from "vitest";
import { missionPath, swipeDirection } from "./swipe";

describe("mission gestures", () => {
  it("dismisses a left swipe", () => expect(swipeDirection(-105, 12)).toBe("skip"));
  it("opens the selected post on a right swipe", () => {
    expect(swipeDirection(95, -12)).toBe("like");
    expect(missionPath("abc-123")).toBe("/missions/abc-123");
  });
  it("ignores vertical scrolling and diagonal drags", () => {
    expect(swipeDirection(110, -300)).toBeNull();
    expect(swipeDirection(-95, 90)).toBeNull();
  });
  it("ignores taps and short movements", () => {
    expect(swipeDirection(0, 0)).toBeNull();
    expect(swipeDirection(65, 0)).toBeNull();
  });
});
