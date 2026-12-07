import { b2bMailTemplates } from "../mail-templates.js";

/*
 * L'avis à l'ancien détenteur : la détention est passée à une autre adresse,
 * il reste gestionnaire, et il sait quoi faire si ce n'est pas voulu.
 */

const REGISTRY = b2bMailTemplates({
  supportEmail: "admin@lfc.test",
  backOfficeUrl: "https://bo.lfc.test",
});
const transferred = REGISTRY["customer.holder-transferred"];

function render(overrides: Partial<Parameters<typeof transferred>[0]> = {}) {
  return transferred({
    firstName: "Christophe",
    companyName: "CCAS de Val",
    newHolderEmail: "cuisine@ccas.fr",
    ...overrides,
  });
}

describe("l'avis de transfert de la détention", () => {
  it("nomme la société dans l'objet", () => {
    expect(render().subject).toBe("La détention de l'espace CCAS de Val a changé");
  });

  it("dit à quelle adresse la détention est passée, et qu'il reste gestionnaire", () => {
    const { html, text } = render();

    for (const body of [html, text ?? ""]) {
      expect(body).toContain("cuisine@ccas.fr");
      expect(body).toContain("Vous restez gestionnaire");
    }
  });

  it("dit quoi faire si le changement n'est pas voulu", () => {
    expect(render().text).toContain("contactez La Folie");
  });

  it("n'offre aucun lien d'accès : il entre comme avant", () => {
    const { html } = render();

    expect(html).not.toMatch(/href="https?:\/\/[^"]*(ticket|connexion)/u);
  });

  it("salue par le prénom, ou sans quand il manque", () => {
    expect(render().html).toContain("Bonjour, Christophe");
    expect(render({ firstName: "" }).html).not.toContain("Bonjour, ");
  });
});
