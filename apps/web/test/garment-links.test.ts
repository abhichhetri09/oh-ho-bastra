import { describe, expect, test } from "bun:test";
import type { AdminBlank } from "@repo/types";
import {
  blankLockNotes,
  garmentLinks,
  lockedBlanks,
  newGarmentDraft,
} from "@/modules/admin/components/garment-links";

const blank = (
  id: string,
  garment: string,
  colour: string,
  size: string,
): AdminBlank =>
  ({
    id,
    name: `${garment}, ${size}, ${colour}`,
    garment,
    stock: 2,
    options: [
      { name: "Colour", value: colour, type: "color", hex: null },
      { name: "Size", value: size, type: "text", hex: null },
    ],
  }) as AdminBlank;

const blanks = [
  blank("test-black", "Test", "Black", "S"),
  blank("test-white", "Test", "White", "S"),
  blank("classis-black", "Classis", "Black", "S"),
  blank("classis-grey", "Classis", "Grey", "S"),
];

const none = { blankIds: new Set<string>() };

describe("garment rows", () => {
  test("a later garment keeps its own colour and size", () => {
    const first = { ...newGarmentDraft("Test"), id: "first" };
    const second = { ...newGarmentDraft("Classis"), id: "second" };
    const drafts = [first, second];

    expect([...lockedBlanks(blanks, drafts, none, "first")]).toEqual([]);
    expect(
      lockedBlanks(blanks, drafts, none, "second").has("classis-black"),
    ).toBe(false);
    expect(
      lockedBlanks(blanks, drafts, none, "second").has("classis-grey"),
    ).toBe(false);
    expect(
      blankLockNotes(blanks, drafts, none, "second")["classis-black"],
    ).toBe(undefined);
  });

  test("the same garment twice locks a blank already chosen above", () => {
    const first = { ...newGarmentDraft("Test"), id: "first" };
    const second = { ...newGarmentDraft("Test"), id: "second" };
    const drafts = [first, second];

    expect(lockedBlanks(blanks, drafts, none, "second").has("test-black")).toBe(
      true,
    );
    expect(blankLockNotes(blanks, drafts, none, "second")["test-black"]).toBe(
      "Already chosen",
    );
  });

  test("create links the same colour and size from both garments", () => {
    const first = {
      ...newGarmentDraft("Test"),
      id: "first",
      prices: { "test-black": "29", "test-white": "29" },
    };
    const second = {
      ...newGarmentDraft("Classis"),
      id: "second",
      prices: { "classis-black": "31", "classis-grey": "31" },
    };
    expect(garmentLinks([first, second], blanks, none)).toEqual({
      links: [
        {
          garment: "Test",
          blank_ids: ["test-black", "test-white"],
          prices: [
            { blank_id: "test-black", selling_price: 2900 },
            { blank_id: "test-white", selling_price: 2900 },
          ],
        },
        {
          garment: "Classis",
          blank_ids: ["classis-black", "classis-grey"],
          prices: [
            { blank_id: "classis-black", selling_price: 3100 },
            { blank_id: "classis-grey", selling_price: 3100 },
          ],
        },
      ],
    });
  });
});
