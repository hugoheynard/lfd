import * as contracts from "@lfd/folie-event-contracts";

/**
 * Cloudflare masque dans ses journaux la valeur d'un en-tête dont le nom
 * contient un de ces mots, et aucun autre
 * (developers.cloudflare.com/workers/runtime-apis/handlers/tail, lu le 2026-12-24).
 */
const REDACTED = /auth|key|secret|token|jwt/u;
const HEADERS = Object.entries(contracts).filter(([name]) => name.endsWith("_HEADER"));

describe("les en-têtes qui portent un secret", () => {
  it("sont tous relevés", () => {
    expect(HEADERS).toHaveLength(5);
  });

  it.each(HEADERS)("%s est masqué dans les journaux de l'hébergeur", (_name, value) => {
    expect(value).toMatch(REDACTED);
  });
});
