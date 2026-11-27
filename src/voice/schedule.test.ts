import { describe, expect, it } from "vitest";
import { nextLocalCheckIn } from "./schedule";

describe("daily check-in scheduling", () => {
  it("interprets the preferred time in Nairobi regardless of the browser time zone", () => {
    expect(
      nextLocalCheckIn("19:00", new Date("2026-11-27T15:51:00Z")).toISOString(),
    ).toBe("2026-11-27T16:00:00.000Z");
  });

  it("advances to the same time tomorrow after the chosen minute", () => {
    expect(
      nextLocalCheckIn("19:00", new Date("2026-11-27T16:00:02Z")).toISOString(),
    ).toBe("2026-11-28T16:00:00.000Z");
  });

  it("uses the next valid calendar day when daylight saving skips the chosen time", () => {
    expect(
      nextLocalCheckIn(
        "02:30",
        new Date("2026-03-08T06:00:00Z"),
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-03-09T06:30:00.000Z");
  });

  it("uses the default time when restoring an invalid preference", () => {
    expect(
      nextLocalCheckIn("23:90", new Date("2026-11-27T07:00:00Z")).toISOString(),
    ).toBe("2026-11-27T16:00:00.000Z");
  });
});
