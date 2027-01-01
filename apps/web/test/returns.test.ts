import { describe, expect, test } from "bun:test";
import { fillReturnDays, tokenizeReturnDays } from "@repo/types";

describe("fillReturnDays", () => {
  test("fills the token and a leftover day count", () => {
    expect(fillReturnDays("Free {days}-day returns", 11)).toBe(
      "Free 11-day returns",
    );
    expect(fillReturnDays("Free 3-day returns", 11)).toBe(
      "Free 11-day returns",
    );
    expect(
      fillReturnDays(
        "Plain tees can be returned within 30 days of delivery.",
        11,
      ),
    ).toBe("Plain tees can be returned within 11 days of delivery.");
  });

  test("leaves other day wording alone", () => {
    expect(fillReturnDays("Orders ship in two to four working days.", 11)).toBe(
      "Orders ship in two to four working days.",
    );
  });

  test("stores a typed day count as the window token", () => {
    expect(tokenizeReturnDays("Free 11-day returns")).toBe(
      "Free {days}-day returns",
    );
    expect(tokenizeReturnDays("returned within 11 days of delivery")).toBe(
      "returned within {days} days of delivery",
    );
  });
});
