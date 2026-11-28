import { PROVISIONAL_FOOTER, provisionalStampLines } from "../provisional-stamp.js";

/** Le tampon d'une impression provisoire, et son pied. */
describe("le tampon d'une impression provisoire", () => {
  it("dit au pied que le plan n'est pas arrêté", () => {
    expect(PROVISIONAL_FOOTER).toBe("Provisoire — plan non arrêté");
  });

  it("tamponne « PROVISOIRE », puis le jour du lot, l'heure de Paris et le numéro", () => {
    // 10:15 UTC un jour d'hiver : 11:15 à Paris. Une date absolue, comparée
    // à elle-même seulement (exception du § 5).
    const printedAt = new Date("2026-01-15T10:15:00.000Z");
    expect(provisionalStampLines("2026-01-16", { run: 4, printedAt })).toEqual([
      "PROVISOIRE",
      "16/01 · tiré à 11:15 · #4",
    ]);
  });
});
