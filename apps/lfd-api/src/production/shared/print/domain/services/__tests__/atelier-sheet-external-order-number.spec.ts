import type { OrderSheetDetails } from "../../../../../channels/commerce/day-orders.reader.js";
import type { ProductionOrderSnapshot } from "../../../../../day/index.js";
import { renderAtelierSheetPdf } from "../atelier-sheet-pdf.js";
import { pdfPages } from "../../../../../../platform/pdf/__tests__/pdf-text.js";
import { PAPER_LOGO } from "./paper-logo.fixture.js";

/**
 * La feuille d'une commande au fournil porte la référence de commande du
 * client, figée à l'arrêt (`reference-de-commande-du-client.md`, § 4) :
 * une ligne sous notre numéro, dans les mots de l'équipe ; absente, la
 * feuille d'avant au bit près. Instants recopiés, jamais comparés à l'horloge.
 */
const SHEET = {
  serviceDay: "2026-10-07",
  closedAt: new Date("2026-10-06T16:00:00.000Z"),
  logo: PAPER_LOGO,
};
const LONGEST = "PO-2026-GROUPE-DES-CHALETS-TIGNES-VAL-0000000778-A";

const DETAILS: OrderSheetDetails = {
  tradeName: "Hôtel des Trois Ponts",
  legalName: "SAS Trois Ponts",
  pickupLabel: null,
  address: null,
  window: null,
  contact: null,
  signatureRequired: false,
  note: "",
  recurring: false,
  externalOrderNumber: null,
  crate: null,
  customerPhone: "",
  settlement: null,
  addressNote: "",
  procedure: [],
};

function order(externalOrderNumber: string | null): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: "ord-1",
    rank: 1,
    reference: "ORD-0001",
    customerLabel: "Hôtel des Trois Ponts",
    fulfillmentMethod: "pickup",
    destination: "Village",
    dueAt: "07:30",
    clientele: "pro",
    siteId: null,
    offPlan: false,
    sheetDetails: { ...DETAILS, externalOrderNumber },
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" }],
  };
}

describe("renderAtelierSheetPdf — la référence de commande du client", () => {
  it("s'imprime sous notre numéro, dans les mots de l'équipe", async () => {
    const [page] = pdfPages(await renderAtelierSheetPdf(order("PO-2026-0778"), SHEET, "", null));

    expect(page).toContain("Réf. de commande donnée par le client : PO-2026-0778");
  });

  it("une référence de 50 caractères s'imprime entière, sur une ligne", async () => {
    const [page] = pdfPages(await renderAtelierSheetPdf(order(LONGEST), SHEET, "", null));

    expect(page).toContain(`Réf. de commande donnée par le client : ${LONGEST}`);
  });

  it("sans référence, la feuille d'avant au bit près", async () => {
    const withoutBlock = await renderAtelierSheetPdf(
      { ...order(null), sheetDetails: null },
      SHEET,
      "",
      null,
    );
    const withoutReference = await renderAtelierSheetPdf(order(null), SHEET, "", null);

    expect(withoutReference.equals(withoutBlock)).toBe(true);
  });
});
