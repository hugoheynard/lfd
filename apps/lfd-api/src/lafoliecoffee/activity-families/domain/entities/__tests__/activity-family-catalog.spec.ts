import {
  ActivityFamilyWithoutPrefixError,
  DuplicateActivityFamilyIdError,
  DuplicateActivityFamilyLabelError,
  InvalidActivityFamilyLabelError,
  InvalidNafPrefixError,
  OverlappingNafPrefixesError,
  ReservedActivityFamilyIdError,
  TooManyActivityFamiliesError,
} from "../../errors/activity-family-errors.js";
import type { ActivityFamilyProps } from "../activity-family.js";
import { ActivityFamilyCatalog, MAX_ACTIVITY_FAMILIES } from "../activity-family-catalog.js";

/** Les quatre familles que la migration sème. */
const SEEDED: readonly ActivityFamilyProps[] = [
  { id: "hospitality", label: "Hôtellerie", prefixes: ["55"] },
  { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] },
  { id: "cafe_bar", label: "Café, bar", prefixes: ["5630"] },
  { id: "food_retail", label: "Commerce alimentaire", prefixes: ["4711", "472", "1071"] },
];

const seeded = (): ActivityFamilyCatalog => ActivityFamilyCatalog.rehydrate(SEEDED);

describe("le catalogue des familles d'activité", () => {
  it.each([
    ["55.10Z", "hospitality"],
    ["55.20Z", "hospitality"],
    ["56.10A", "restaurant"],
    ["56.10C", "restaurant"],
    ["56.21Z", "restaurant"],
    ["56.29B", "restaurant"],
    ["56.30Z", "cafe_bar"],
    ["47.11B", "food_retail"],
    ["47.24Z", "food_retail"],
    ["10.71C", "food_retail"],
    ["62.01Z", "other"],
    ["47.71Z", "other"],
  ])("range %s en %s, comme les familles semées", (naf, family) => {
    expect(seeded().familyOf(naf)).toBe(family);
  });

  it("lit le code sans point, en minuscules ou entouré d'espaces", () => {
    expect(seeded().familyOf("5630Z")).toBe("cafe_bar");
    expect(seeded().familyOf(" 56.10a ")).toBe("restaurant");
  });

  it("range un code vide en « non renseignée », jamais dans une famille", () => {
    expect(seeded().familyOf("")).toBe("unknown");
    expect(seeded().familyOf(" . ")).toBe("unknown");
  });

  it("rend ses cases dans l'ordre de l'écran, puis les deux cases fixes", () => {
    expect(seeded().cells()).toEqual([
      { key: "hospitality", label: "Hôtellerie" },
      { key: "restaurant", label: "Restauration" },
      { key: "cafe_bar", label: "Café, bar" },
      { key: "food_retail", label: "Commerce alimentaire" },
      { key: "other", label: "Autre activité" },
      { key: "unknown", label: "Activité non renseignée" },
    ]);
  });

  it("se remplace par la liste de l'écran, normalisée et dans son ordre", () => {
    const catalog = seeded();
    catalog.replace([
      { id: "cafe_bar", label: " Cafés ", prefixes: ["56.30"] },
      { id: "restaurant", label: "Restauration", prefixes: ["56.1"] },
    ]);
    expect(catalog.families.map((family) => family.toProps())).toEqual([
      { id: "cafe_bar", label: "Cafés", prefixes: ["5630"] },
      { id: "restaurant", label: "Restauration", prefixes: ["561"] },
    ]);
    expect(catalog.familyOf("56.29B")).toBe("other");
  });

  describe("refuse", () => {
    it("deux familles qui se recouvrent, en nommant les deux", () => {
      const catalog = seeded();
      const replace = (): void =>
        catalog.replace([
          { id: "a", label: "Restauration", prefixes: ["56"] },
          { id: "b", label: "Cafés", prefixes: ["56.10"] },
        ]);
      expect(replace).toThrow(OverlappingNafPrefixesError);
      expect(replace).toThrow("56 (Restauration) recouvre 5610 (Cafés)");
    });

    it("un recouvrement dans une même famille, et un début répété", () => {
      expect(() =>
        ActivityFamilyCatalog.rehydrate([{ id: "a", label: "A", prefixes: ["5610", "561"] }]),
      ).toThrow("561 (A) recouvre 5610 (A)");
      expect(() =>
        ActivityFamilyCatalog.rehydrate([
          { id: "a", label: "A", prefixes: ["56.1"] },
          { id: "b", label: "B", prefixes: ["561"] },
        ]),
      ).toThrow(OverlappingNafPrefixesError);
    });

    it("un début mal formé", () => {
      expect(() => seeded().replace([{ id: "a", label: "A", prefixes: ["5"] }])).toThrow(
        InvalidNafPrefixError,
      );
    });

    it("un nom vide, ou trop long", () => {
      expect(() => seeded().replace([{ id: "a", label: "  ", prefixes: ["56"] }])).toThrow(
        InvalidActivityFamilyLabelError,
      );
      expect(() =>
        seeded().replace([{ id: "a", label: "x".repeat(61), prefixes: ["56"] }]),
      ).toThrow(InvalidActivityFamilyLabelError);
    });

    it("deux noms égaux sans la casse", () => {
      expect(() =>
        seeded().replace([
          { id: "a", label: "Cafés", prefixes: ["5630"] },
          { id: "b", label: "cafés ", prefixes: ["561"] },
        ]),
      ).toThrow(DuplicateActivityFamilyLabelError);
    });

    it("deux familles sous la même clé", () => {
      expect(() =>
        seeded().replace([
          { id: "a", label: "A", prefixes: ["5630"] },
          { id: "a", label: "B", prefixes: ["561"] },
        ]),
      ).toThrow(DuplicateActivityFamilyIdError);
    });

    it("une famille sans début de code", () => {
      expect(() => seeded().replace([{ id: "a", label: "A", prefixes: [] }])).toThrow(
        ActivityFamilyWithoutPrefixError,
      );
    });

    it(`plus de ${MAX_ACTIVITY_FAMILIES} familles`, () => {
      const eleven = Array.from({ length: MAX_ACTIVITY_FAMILIES + 1 }, (_, index) => ({
        id: `f${index}`,
        label: `Famille ${index}`,
        prefixes: [String(10 + index)],
      }));
      expect(() => seeded().replace(eleven)).toThrow(TooManyActivityFamiliesError);
      expect(() => seeded().replace(eleven.slice(0, MAX_ACTIVITY_FAMILIES))).not.toThrow();
    });

    it.each(["other", "unknown"])("la clé réservée %s", (id) => {
      expect(() => seeded().replace([{ id, label: "A", prefixes: ["56"] }])).toThrow(
        ReservedActivityFamilyIdError,
      );
    });

    it("en bloc : un refus laisse le catalogue tel qu'il était", () => {
      const catalog = seeded();
      expect(() => catalog.replace([{ id: "a", label: "", prefixes: ["56"] }])).toThrow();
      expect(catalog.families).toHaveLength(SEEDED.length);
    });
  });
});
