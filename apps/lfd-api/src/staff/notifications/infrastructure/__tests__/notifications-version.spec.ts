import { notificationsVersion } from "../notifications-version.js";

const AT = new Date("2026-12-04T10:00:00.000Z");
const LATER = new Date("2026-12-04T10:00:05.000Z");

describe("notificationsVersion", () => {
  it("vaut zéro sur une table vide", () => {
    expect(notificationsVersion(0, null, null)).toBe(0);
  });

  it("change quand une notification arrive", () => {
    expect(notificationsVersion(3, AT, null)).not.toBe(notificationsVersion(4, LATER, null));
  });

  it("change quand une notification est lue", () => {
    expect(notificationsVersion(3, AT, null)).not.toBe(notificationsVersion(3, AT, LATER));
  });

  it("reste un entier JSON sûr", () => {
    const version = notificationsVersion(2 ** 30, LATER, LATER);
    expect(Number.isSafeInteger(version)).toBe(true);
    expect(version).toBeGreaterThanOrEqual(0);
  });
});
