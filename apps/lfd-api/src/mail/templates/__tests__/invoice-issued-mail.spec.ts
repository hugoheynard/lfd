import { b2bMailTemplates } from "../mail-templates.js";
import { MAIL_LOGO_ATTACHMENT } from "../mail-logo.js";

/*
 * « Votre facture FA-… » (facture-emise.md) : numéro,
 * date, période, TTC, échéance et moyen de paiement ; le PDF/A-3 (E3b) en
 * pièce jointe quand il est rendu.
 */

const REGISTRY = b2bMailTemplates({
  supportEmail: "admin@lfc.test",
  backOfficeUrl: "https://bo.lfc.test",
});
const invoice = REGISTRY["customer.invoice-issued"];

function render(overrides: Partial<Parameters<typeof invoice>[0]> = {}) {
  return invoice({
    invoiceNumber: "FA-LFD-2026-000007",
    sellerName: "La Folie Douce",
    buyerName: "Boulangerie du Port",
    issuedOn: "mercredi 30 septembre 2026",
    period: "du 5 au 11 octobre 2026",
    total: "1 234,56 €",
    dueOn: "jeudi 15 octobre 2026",
    paymentMeans: "Prélèvement SEPA — mandat RUM-PORT-1",
    bankTransferReference: null,
    invoicesUrl: "https://boutique.test/mon-compte#compte-invoices",
    document: null,
    locale: "fr",
    ...overrides,
  });
}

describe("le courriel « votre facture »", () => {
  it("porte numéro, date, période, payeur, échéance, règlement, TTC et le lien", () => {
    const rendered = render();

    expect(rendered.subject).toBe("Votre facture FA-LFD-2026-000007 — La Folie Douce");
    for (const expected of [
      "FA-LFD-2026-000007",
      "mercredi 30 septembre 2026",
      "pour les commandes du 5 au 11 octobre 2026",
      "Boulangerie du Port",
      "jeudi 15 octobre 2026",
      "RUM-PORT-1",
      "1 234,56 €",
      "https://boutique.test/mon-compte#compte-invoices",
    ]) {
      expect(rendered.html).toContain(expected);
    }
    // Rendu en échec : l'e-mail part sans pièce, et ne l'annonce pas.
    expect(rendered.attachments).toEqual([MAIL_LOGO_ATTACHMENT]); // le logo d'en-tête, et rien d'autre
    expect(rendered.html).not.toContain("jointe");
  });

  it("joint le PDF Factur-X rendu, sous le nom de la pièce, et l'annonce", () => {
    const rendered = render({
      document: { fileName: "FA-LFD-2026-000007.pdf", pdfBase64: "JVBERi0=" },
    });

    expect(rendered.attachments).toEqual([
      {
        filename: "FA-LFD-2026-000007.pdf",
        contentBase64: "JVBERi0=",
        contentType: "application/pdf",
      },
      MAIL_LOGO_ATTACHMENT,
    ]);
    expect(rendered.html).toContain("format PDF Factur-X");
  });

  it("sans origine de boutique, pas de bouton ; sans moyen figé ni période, pas de ligne", () => {
    const rendered = render({ invoicesUrl: "", paymentMeans: null, period: null });

    expect(rendered.html).not.toContain("Voir mes factures");
    expect(rendered.html).not.toContain("Règlement");
    expect(rendered.html).not.toContain("Période");
  });

  it("à payer par carte : le bouton mène à la page du lien, la ligne dit la carte et l'échéance", () => {
    const rendered = render({
      paymentMeans: null,
      payByCardUrl: "https://boutique.test/payer/tok_1",
    });

    expect(rendered.html).toContain("https://boutique.test/payer/tok_1");
    expect(rendered.html).toContain("Payer la facture");
    expect(rendered.html).toContain(
      "Par carte bancaire, avant le jeudi 15 octobre 2026, avec le bouton « Payer la facture » ci-dessous.",
    );
    expect(rendered.html).not.toContain("https://boutique.test/mon-compte#compte-invoices");
  });

  it("sans lien vivant, la facture carte retombe sur « Mes factures »", () => {
    const rendered = render({ paymentMeans: null, payByCardUrl: null });

    expect(rendered.html).toContain("https://boutique.test/mon-compte#compte-invoices");
    expect(rendered.html).not.toContain("Payer la facture");
  });

  it("au virement : l'échéance et la référence, les coordonnées renvoyées à la facture jointe", () => {
    const rendered = render({ paymentMeans: null, bankTransferReference: "FA-LFD-2026-000007" });

    expect(rendered.text?.replace(/\s+/gu, " ")).toContain(
      "À régler par virement avant le jeudi 15 octobre 2026, en indiquant la référence " +
        "FA-LFD-2026-000007 : les coordonnées bancaires figurent sur la facture jointe.",
    );
    expect(rendered.html).not.toContain("RUM");
    expect(rendered.html).not.toContain("IBAN");
  });

  it.each([
    ["fr", "Cette facture concerne la commande CMD-12, facturée à part."],
    ["en", "This invoice is for order CMD-12, invoiced separately."],
    ["it", "Questa fattura riguarda l'ordine CMD-12, fatturato a parte."],
  ] as const)("une facture à part nomme sa commande (%s)", (locale, sentence) => {
    const text = render({ locale, separateOrderNumber: "CMD-12" }).text ?? "";

    expect(text.replace(/\s+/gu, " ")).toContain(sentence);
  });

  it("une facture habituelle, ou une demande rangée sans la donnée, n'en dit rien", () => {
    expect(render().text).not.toContain("à part");
  });

  it("dit ses mots dans la langue demandée — les valeurs restent celles reçues (suite (c))", () => {
    const english = render({ locale: "en" });
    const italian = render({ locale: "it" });

    expect(english.subject).toBe("Your invoice FA-LFD-2026-000007 — La Folie Douce");
    expect(english.html).toContain("See my invoices");
    expect(english.html).toContain("Total incl. VAT");
    expect(italian.subject).toBe("La sua fattura FA-LFD-2026-000007 — La Folie Douce");
    expect(italian.html).toContain("Vedi le mie fatture");
  });
});

describe("le courriel « votre facture » d'un organisme public (Chorus Pro, P3)", () => {
  it("dit la condition de paiement au lieu d'une date, et le virement sans date", () => {
    const rendered = render({
      paymentMeans: null,
      bankTransferReference: "FA-LFD-2026-000007",
      publicPaymentDeadlineDays: 30,
    });

    expect(rendered.html).toContain(
      "30 jours à compter de la réception de la facture sur Chorus Pro",
    );
    expect(rendered.html).toContain("Par virement (mandat administratif)");
    expect(rendered.html).not.toContain("jeudi 15 octobre 2026");
    expect(rendered.html).not.toContain("avant le");
  });
});
