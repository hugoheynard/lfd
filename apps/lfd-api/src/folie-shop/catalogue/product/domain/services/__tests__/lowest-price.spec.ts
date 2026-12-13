import { lowestPriceOver, REFERENCE_PRICE_WINDOW_DAYS, type PriceChange } from "../lowest-price.js";

const DAY = 24 * 60 * 60 * 1000;
/** L'instant de la lecture : un repère, les changements se placent par rapport à lui. */
const NOW = new Date(100 * DAY);
const START = NOW.getTime() - REFERENCE_PRICE_WINDOW_DAYS * DAY;

function change(atMs: number, fromCents: number | null, toCents: number): PriceChange {
  return { variantId: "v", at: new Date(atMs), fromCents, toCents };
}

describe("lowestPriceOver — le prix de référence (§ 5.10)", () => {
  it("sans aucun prix posé, ne rend rien", () => {
    expect(lowestPriceOver([], NOW)).toBeNull();
  });

  it("sans changement dans la fenêtre, rend le prix courant", () => {
    expect(lowestPriceOver([change(START - 5 * DAY, null, 2500)], NOW)).toBe(2500);
  });

  it("le plus bas pratiqué dans la fenêtre, prix d'entrée compris", () => {
    const history = [
      change(START - DAY, null, 3000),
      change(START + 2 * DAY, 3000, 2000),
      change(START + 10 * DAY, 2000, 3500),
    ];

    expect(lowestPriceOver(history, NOW)).toBe(2000);
  });

  it("un prix pratiqué avant la fenêtre mais remplacé avant elle ne compte pas", () => {
    const history = [change(START - 9 * DAY, null, 1000), change(START - DAY, 1000, 3000)];

    expect(lowestPriceOver(history, NOW)).toBe(3000);
  });

  it("borne du début : un changement pile au début remplace l'ancien prix", () => {
    const history = [change(START - DAY, null, 1000), change(START, 1000, 3000)];

    expect(lowestPriceOver(history, NOW)).toBe(3000);
  });

  it("borne du début : une milliseconde après, l'ancien prix a été pratiqué dans la fenêtre", () => {
    const history = [change(START - DAY, null, 1000), change(START + 1, 1000, 3000)];

    expect(lowestPriceOver(history, NOW)).toBe(1000);
  });

  it("borne de fin : un changement à l'instant compte, un changement après lui non", () => {
    const history = [
      change(START - DAY, null, 3000),
      change(NOW.getTime(), 3000, 2900),
      change(NOW.getTime() + 1, 2900, 100),
    ];

    expect(lowestPriceOver(history, NOW)).toBe(2900);
  });

  it("une baisse il y a 31 jours ne compte plus, il y a 29 jours si", () => {
    const sale = (daysAgo: number) => [
      change(NOW.getTime() - 60 * DAY, null, 3000),
      change(NOW.getTime() - daysAgo * DAY, 3000, 1500),
      change(NOW.getTime() - (daysAgo - 0.5) * DAY, 1500, 3000),
    ];

    expect(lowestPriceOver(sale(31), NOW)).toBe(3000);
    expect(lowestPriceOver(sale(29), NOW)).toBe(1500);
  });

  it("l'ordre de l'historique n'importe pas", () => {
    const history = [change(START + DAY, 3000, 1800), change(START - DAY, null, 3000)];

    expect(lowestPriceOver(history, NOW)).toBe(1800);
  });

  it("le premier prix posé dans la fenêtre : seuls les prix d'après comptent", () => {
    expect(lowestPriceOver([change(START + DAY, null, 2200)], NOW)).toBe(2200);
  });

  /** 0 est un prix pratiqué (offert), pas l'absence de prix : il ne s'efface pas en `null`. */
  it("un prix à 0 est le plus bas, et se rend comme tel", () => {
    const history = [change(START - DAY, null, 2500), change(START + DAY, 2500, 0)];

    expect(lowestPriceOver(history, NOW)).toBe(0);
  });

  it("un historique entièrement postérieur à l'instant, ou lu avant le premier prix, ne rend rien", () => {
    expect(lowestPriceOver([change(NOW.getTime() + DAY, null, 2500)], NOW)).toBeNull();
    expect(
      lowestPriceOver([change(NOW.getTime() - 1, null, 2500)], new Date(NOW.getTime() - 2)),
    ).toBeNull();
  });

  it("un changement pile au début, suivi d'autres dans la fenêtre : il compte comme prix d'entrée", () => {
    const earlier = change(START - DAY, null, 500);
    const atStart = change(START, 500, 3000);
    const lower = change(START + DAY, 3000, 2800);

    expect(lowestPriceOver([earlier, atStart, lower], NOW)).toBe(2800);
    expect(lowestPriceOver([earlier, atStart], NOW)).toBe(3000);
  });

  it("la fenêtre se règle par le nombre de jours, et l'historique donné n'est pas réordonné", () => {
    const sale = change(NOW.getTime() - DAY / 2, 3000, 1000);
    const entry = change(NOW.getTime() - 5 * DAY, null, 3000);
    const history = [sale, entry];

    expect(lowestPriceOver(history, NOW, 1)).toBe(1000);
    expect(lowestPriceOver([entry], NOW, 1)).toBe(3000);
    expect(history).toEqual([sale, entry]);
  });
});
