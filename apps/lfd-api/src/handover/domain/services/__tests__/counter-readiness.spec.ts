import { counterReadyAtOf } from "../counter-readiness.js";

// Des instants qui ne se comparent qu'entre eux : aucune horloge ici.
const PLACED_AT = new Date("2026-11-29T08:00:00.000Z");
const BAKED_AT = new Date("2026-11-29T10:00:00.000Z");

describe("counterReadyAtOf — quand une commande est prête pour le comptoir", () => {
  it("fabriquée : quand le fournil l'a déclarée prête", () => {
    expect(counterReadyAtOf({ fromShelf: false, readyAt: BAKED_AT, placedAt: PLACED_AT })).toBe(
      BAKED_AT,
    );
  });

  it("fabriquée, pas encore déclarée : pas prête", () => {
    expect(counterReadyAtOf({ fromShelf: false, readyAt: null, placedAt: PLACED_AT })).toBeNull();
  });

  it("prise en vitrine : préparée d'office à la saisie", () => {
    expect(counterReadyAtOf({ fromShelf: true, readyAt: null, placedAt: PLACED_AT })).toBe(
      PLACED_AT,
    );
  });

  it("prise en vitrine : la saisie fait foi, même si une déclaration du fournil traînait", () => {
    expect(counterReadyAtOf({ fromShelf: true, readyAt: BAKED_AT, placedAt: PLACED_AT })).toBe(
      PLACED_AT,
    );
  });
});
