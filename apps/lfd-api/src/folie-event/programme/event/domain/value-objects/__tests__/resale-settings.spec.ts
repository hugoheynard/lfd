import {
  checkedResaleSettings,
  DEFAULT_RESALE_SETTINGS,
  InvalidResaleSettingsError,
  sameResaleSettings,
} from "../resale-settings.js";

describe("Les réglages de la revente (plan-e6, § 6.1)", () => {
  it("fermée par défaut, deux heures avant les portes, sans frais", () => {
    expect(checkedResaleSettings(DEFAULT_RESALE_SETTINGS)).toEqual({
      price: null,
      opens: "sold_out",
      closesMinutesBefore: 120,
      feeCents: 0,
    });
  });

  it.each([60, 43_200])("ferme %i minutes avant les portes : admis", (closesMinutesBefore) => {
    const settings = { ...DEFAULT_RESALE_SETTINGS, closesMinutesBefore };
    expect(checkedResaleSettings(settings)).toBe(settings);
  });

  it.each([59, 43_201, 90.5, -1])("ferme %d minutes avant : refusé", (closesMinutesBefore) => {
    expect(() =>
      checkedResaleSettings({ ...DEFAULT_RESALE_SETTINGS, closesMinutesBefore }),
    ).toThrow(InvalidResaleSettingsError);
  });

  it.each([-1, 0.5, 10_000_001])("des frais de %d centimes : refusés", (feeCents) => {
    expect(() => checkedResaleSettings({ ...DEFAULT_RESALE_SETTINGS, feeCents })).toThrow(
      InvalidResaleSettingsError,
    );
  });

  it("un seul champ qui change suffit à les distinguer", () => {
    const same = { ...DEFAULT_RESALE_SETTINGS };
    expect(sameResaleSettings(DEFAULT_RESALE_SETTINGS, same)).toBe(true);
    for (const over of [
      { price: "paid" as const },
      { opens: "always" as const },
      { closesMinutesBefore: 180 },
      { feeCents: 1 },
    ]) {
      expect(sameResaleSettings(DEFAULT_RESALE_SETTINGS, { ...same, ...over })).toBe(false);
    }
  });
});
