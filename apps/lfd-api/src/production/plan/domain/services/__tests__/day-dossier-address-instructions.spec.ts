import type { Buffer } from "node:buffer";

import type { OrderSheetDetails } from "../../../../channels/commerce/day-orders.reader.js";
import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import { dayDossierOf } from "../day-dossier.js";
import { renderDayDossierPdf } from "../day-dossier-pdf.js";
import { PAPER_LOGO } from "../../../../shared/print/domain/services/__tests__/paper-logo.fixture.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";

/**
 * **Les consignes de l'adresse sur le bon du dossier** : la note de l'adresse
 * toujours, la procédure de livraison seulement quand le réglage du dossier
 * la demande (décidé par Hugo le 2026-12-20).
 *
 * Les instants ne sont que recopiés dans le pied — rien ne les compare à
 * l'horloge (exception étroite du §5).
 */
const STAMP = {
  serviceDay: "2026-10-08",
  closedAt: new Date("2026-10-07T18:00:00.000Z"),
  retakenAt: null,
  closedBy: null,
  retakenByName: null,
  printRun: 1,
};

const DETAILS: OrderSheetDetails = {
  tradeName: "Hôtel des Trois Ponts",
  legalName: "SAS Trois Ponts",
  pickupLabel: null,
  address: { line1: "3 rue du Four", line2: "", postalCode: "73150", city: "Val d'Isère" },
  window: null,
  contact: null,
  signatureRequired: false,
  note: "",
  recurring: false,
  externalOrderNumber: null,
  crate: null,
  customerPhone: "",
  settlement: null,
  addressNote: "Porte du fond",
  procedure: [
    { title: "Portail", body: "Code 1234" },
    { title: "Quai", body: "Bacs à gauche" },
  ],
};

function order(details: OrderSheetDetails | null): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: "id-ORD-0001",
    rank: 1,
    reference: "ORD-0001",
    customerLabel: "Hôtel des Trois Ponts",
    fulfillmentMethod: "delivery",
    destination: "3 rue du Four",
    dueAt: "07:30",
    clientele: null,
    siteId: null,
    offPlan: false,
    sheetDetails: details,
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" }],
  };
}

async function sheetOf(
  details: OrderSheetDetails | null,
  deliveryProcedure?: boolean,
): Promise<string> {
  const bytes: Buffer = await renderDayDossierPdf(
    dayDossierOf([order(details)], new Map()),
    STAMP,
    {
      logo: PAPER_LOGO,
      colisageUrlOf: () => "",
      colors: new Map(),
      resupplyColors: new Map(),
      deliveryNotes: new Map(),
      ...(deliveryProcedure === undefined ? {} : { deliveryProcedure }),
    },
  );
  return pdfPages(bytes)[2] ?? "";
}

describe("renderDayDossierPdf — les consignes de l'adresse", () => {
  it("le bon porte toujours la note de l'adresse, sans la procédure quand le réglage est éteint", async () => {
    const sheet = await sheetOf(DETAILS);
    expect(sheet).toContain("CONSIGNES DE L'ADRESSE");
    expect(sheet).toContain("Porte du fond");
    expect(sheet).not.toContain("DE LIVRAISON");
    expect(sheet).not.toContain("Code 1234");
  });

  it("le réglage coché imprime les étapes numérotées, dans l'ordre, après la note de l'adresse", async () => {
    const sheet = await sheetOf(DETAILS, true);
    expect(sheet).toContain("DE LIVRAISON");
    expect(sheet).toContain("1. Portail");
    expect(sheet).toContain("Code 1234");
    expect(sheet).toContain("2. Quai");
    expect(sheet.indexOf("1. Portail")).toBeGreaterThan(sheet.indexOf("Porte du fond"));
    expect(sheet.indexOf("2. Quai")).toBeGreaterThan(sheet.indexOf("1. Portail"));
  });

  it("sans consignes ni procédure, rien ne s'imprime, réglage coché ou non", async () => {
    const empty = { ...DETAILS, addressNote: "", procedure: [] };
    for (const sheet of [await sheetOf(empty, true), await sheetOf(null, true)]) {
      expect(sheet).not.toContain("CONSIGNES DE L'ADRESSE");
      expect(sheet).not.toContain("DE LIVRAISON");
      expect(sheet).not.toMatch(/undefined|null/);
    }
  });
});
