import { BRAND_LOGO } from "../../../../../../platform/brand/__tests__/fixed-brand-logo.js";
import { pdfText } from "../../../../../orders/domain/services/__tests__/pdf-text.js";
import { specimenRetailReceipt } from "../../../application/document-specimens/specimen-retail-receipt.js";
import { retailReceiptOf, type RetailReceipt } from "../retail-receipt.js";
import { INVOICE_ON_REQUEST, PAID_ONLINE, renderRetailReceiptPdf } from "../retail-receipt-pdf.js";
import { ACCOUNT, follow, line, paper, sale, SELLER } from "./retail-receipt.fixture.js";

const render = (receipt: RetailReceipt) => renderRetailReceiptPdf(receipt, { logo: BRAND_LOGO });
const textOf = async (receipt: RetailReceipt) => pdfText(await render(receipt));

const base = { seller: SELLER, method: "pickup" } as const;
/** Le tiret long n'a pas de lettre dans le texte extrait. */
const OFFERED_CIDER = /Cidre doux .{1,2} ?offert/u;
const simple = () => retailReceiptOf({ ...base, sale: sale(), papers: [paper()] });

/** Les pages du document, comptées dans son arbre. */
function pagesOf(bytes: Buffer): number {
  return bytes.toString("latin1").match(/\/Type \/Page\b/gu)?.length ?? 0;
}

describe("renderRetailReceiptPdf", () => {
  it("dit le vendeur, la commande, le jour, l'article, la TVA et le moyen", async () => {
    const text = await textOf(simple());
    for (const said of [
      "REÇU",
      "Commande ORD-1",
      "Retirée le 22 décembre 2026",
      "La Folie Douce",
      "12 rue du Fournil",
      "France",
      "SIREN 552100554",
      "RCS Chambéry",
      "TVA intracommunautaire FR89552100554",
      "Pain de campagne",
      "5,5 %",
      "19,90",
      "1,10",
      "21,00",
      PAID_ONLINE,
      INVOICE_ON_REQUEST,
    ]) {
      expect(text).toContain(said);
    }
    expect(text).not.toContain("Net payé");
  });

  it("ne se dit ni facture, ni caisse, ni ticket, et tait le compte d'encaissement", async () => {
    const text = (await textOf(simple())).replaceAll(INVOICE_ON_REQUEST, "");
    expect(text).not.toMatch(/facture|caisse|ticket/iu);
    expect(text).not.toContain(ACCOUNT);
  });

  it("le reçu d'exemple : trois taux, remise, bon, port, remboursement et net", async () => {
    const text = await textOf(specimenRetailReceipt(new Date("2026-12-22T10:00:00.000Z")));
    for (const said of [
      "EXEMPLE-0001",
      "Livrée le 21 décembre 2026",
      "Offre de rentrée (10 %)",
      "Bon de fidélité",
      "Livraison",
      "5,5 %",
      "10 %",
      "20 %",
      "37,62",
      "Remboursement du 22 décembre 2026",
      "Net payé",
      "32,62",
    ]) {
      expect(text).toContain(said);
    }
  });

  it("un cadeau : « offert », sa valeur dans la convention du reçu, et rien quand elle est inconnue", async () => {
    const offered = (value: { ttcCents: number | null; millicents: number | null }) =>
      line({ productName: "Cidre doux", quantity: 3, offered: value });
    const known = paper([line(), offered({ ttcCents: 800, millicents: 666_667 })]);
    const unknown = paper([line(), offered({ ttcCents: null, millicents: null })]);

    const ttc = await textOf(retailReceiptOf({ ...base, sale: sale(), papers: [known] }));
    expect(ttc).toMatch(OFFERED_CIDER);
    expect(ttc).toContain("valeur 8,00");
    expect(ttc).toContain("0,00");
    const pretax = { ...base, sale: sale(), papers: [known], pretaxOnly: true };
    expect(await textOf(retailReceiptOf(pretax))).toContain("valeur 6,66667");
    const before = await textOf(retailReceiptOf({ ...base, sale: sale(), papers: [unknown] }));
    expect(before).toMatch(OFFERED_CIDER);
    expect(before).not.toContain("valeur");
  });

  it("un remboursement annulé se dit, daté", async () => {
    const back = sale();
    follow(back, "2026-12-23T10:00:00.000Z", ["re_1", 700]);
    follow(back, "2026-12-24T10:00:00.000Z");
    const text = await textOf(retailReceiptOf({ ...base, sale: back, papers: [paper()] }));
    expect(text).toContain("Remboursement du 23 décembre 2026");
    expect(text).toContain("Remboursement annulé le 24 décembre 2026");
    expect(text).toContain("Net payé");
  });

  it("une commande sans TTC figé s'imprime hors taxe, jusqu'au total payé", async () => {
    const papers = [paper([line({ unitPriceTtcCents: null, lineTotalTtcCents: null })])];
    const text = await textOf(retailReceiptOf({ ...base, sale: sale(), papers, pretaxOnly: true }));
    for (const said of [
      "PU HT",
      "Total HT",
      "Articles HT",
      "19,90",
      "1,10",
      "21,00",
      PAID_ONLINE,
    ]) {
      expect(text).toContain(said);
    }
    expect(text).not.toContain("PU TTC");
  });

  it("une longue commande se pagine, l'en-tête repris ; mêmes entrées, mêmes octets", async () => {
    const lines = Array.from({ length: 70 }, (_, index) =>
      line({ sku: `S-${String(index)}`, unitPriceTtcCents: 30, lineTotalTtcCents: 30 }),
    );
    const receipt = retailReceiptOf({ ...base, sale: sale(), papers: [paper(lines)] });
    const bytes = await render(receipt);
    expect(pagesOf(bytes)).toBeGreaterThan(1);
    expect(pdfText(bytes)).toContain(`Page 1 / ${String(pagesOf(bytes))}`);
    expect((await render(receipt)).equals(bytes)).toBe(true);
  });
});
