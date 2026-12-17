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
});
