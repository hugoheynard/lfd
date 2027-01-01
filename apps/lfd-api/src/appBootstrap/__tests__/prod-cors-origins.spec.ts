import { PROD_CORS_ORIGINS } from "@lfd/endpoints";

/** Les origines que `main.ts` passe à `enableCors` en production. */
describe("les origines autorisées en production", () => {
  it.each([
    "https://lafoliecoffee.info",
    "https://lfc-ecommerce.pages.dev",
    "https://lfd-backoffice.com",
    "https://lfd-backoffice.pages.dev",
  ])("autorise %s, une adresse que nos déploiements servent", (origin) => {
    expect(PROD_CORS_ORIGINS).toContain(origin);
  });

  /** Régression : une build qu'aucun workflow ne met à jour pouvait appeler l'API. */
  it("refuse l'ancienne boutique, dont nous ne maîtrisons plus le contenu", () => {
    expect(PROD_CORS_ORIGINS).not.toContain("https://lfc-b2b.pages.dev");
  });

  /**
   * Régression : deux adresses `pages.dev` dont le nom ne résolvait plus restaient
   * admises — un nom de projet libéré se reprend par n'importe quel compte.
   */
  it.each(["https://lfc-b2b-admin.pages.dev", "https://lfc-pim.pages.dev"])(
    "refuse %s, une adresse qu'aucun de nos projets ne sert plus",
    (origin) => {
      expect(PROD_CORS_ORIGINS).not.toContain(origin);
    },
  );

  it("n'autorise rien d'autre que les adresses servies", () => {
    expect(PROD_CORS_ORIGINS).toHaveLength(4);
  });
});
