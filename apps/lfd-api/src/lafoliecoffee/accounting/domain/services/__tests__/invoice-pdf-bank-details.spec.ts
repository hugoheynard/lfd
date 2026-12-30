import {
  Invoice,
  issueInput,
  TEST_FONTS,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { drawnUnicodeText } from "../../../../../invoicing/channels/__tests__/pdf-objects.js";
import {
  renderFacturXml,
  renderInvoicePdf,
} from "../../../../../invoicing/channels/documents/index.js";
import { facturXSamples } from "./facturx-samples.js";

/**
 * **L'annexe « Coordonnées bancaires »** (demandée par Hugo le 2026-12-30) : en
 * dernière page de toute facture, quel que soit son mode de règlement.
 */
const TITLE = "Annexe — Coordonnées bancaires";
const INFORMATION = "elle ne change pas le mode de règlement";

async function textOf(invoice: Invoice, xml: string | null = renderFacturXml(invoice)) {
  const pdf = await renderInvoicePdf({ invoice, xml, fonts: TEST_FONTS, logo: null });
  return drawnUnicodeText(pdf).replace(/\s+/gu, " ");
}

function sample(name: string): Invoice {
  const found = facturXSamples().find((piece) => piece.name === name);
  if (found === undefined) {
    throw new Error(`pièce témoin introuvable : ${name}`);
  }
  return found.invoice;
}

/** Ce que l'annexe imprime : du titre à la fin de la pièce. */
function annexOf(text: string): string {
  expect(text.split(TITLE)).toHaveLength(2);
  return text.slice(text.indexOf(TITLE));
}

describe("l'annexe « Coordonnées bancaires »", () => {
  it.each([
    "facture-du-mois",
    "prelevement-sepa",
    "carte-acquittee",
    "organisme-public-engagement",
  ])("🔴 « %s » la porte en dernière page, avec le RIB figé du vendeur", async (name) => {
    const invoice = sample(name);
    const { seller, number } = invoice.toState();
    const annex = annexOf(await textOf(invoice));
    const compact = annex.replace(/ /gu, "");

    expect(annex).toContain(number);
    expect(annex).toContain(seller.name);
    expect(compact).toContain(seller.creditorIban);
    expect(annex).toContain("Code banque");
    // La dernière page : son numéro est le total, et rien ne suit.
    const [, page, total] = /page (\d+) \/ (\d+)/u.exec(annex) ?? [];
    expect(page).toBeDefined();
    expect(page).toBe(total);
  });

  it("au prélèvement : dit que la page ne change pas le mode de règlement", async () => {
    expect(annexOf(await textOf(sample("prelevement-sepa")))).toContain(INFORMATION);
  });

  it("au virement : le bloc de règlement reste, et l'annexe redit le compte et la référence", async () => {
    const invoice = sample("virement-sepa");
    const text = await textOf(invoice);
    const annex = annexOf(text);

    expect(text.slice(0, text.indexOf(TITLE))).toContain("Règlement par virement");
    expect(text.replace(/ /gu, "").split(invoice.toState().seller.creditorIban)).toHaveLength(3);
    expect(annex).toContain("Référence à reporter sur le virement");
    expect(annex).not.toContain(INFORMATION);
  });

  it("le PDF à déposer sur Chorus la porte aussi", async () => {
    expect(await textOf(sample("organisme-public-engagement"), null)).toContain(TITLE);
  });

  it("un avoir n'en a pas : personne ne le paie", async () => {
    expect(await textOf(sample("avoir-partiel"))).not.toContain(TITLE);
  });

  it("sans IBAN figé, la pièce sort sans la page plutôt qu'avec un RIB vide", async () => {
    const input = issueInput({});
    const invoice = Invoice.issue({
      ...input,
      paymentMeans: null,
      seller: { ...input.seller, creditorIban: "" },
    });
    expect(await textOf(invoice)).not.toContain(TITLE);
  });
});
