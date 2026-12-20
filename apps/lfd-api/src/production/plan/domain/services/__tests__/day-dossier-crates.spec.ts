import type { OrderSheetDetails } from "../../../../channels/commerce/day-orders.reader.js";
import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import { cratePickupsOf, nextDayOf } from "../day-dossier-crates.js";
import { dayDossierOf } from "../day-dossier.js";
import { type DossierStamp, renderDayDossierPdf } from "../day-dossier-pdf.js";
import { PAPER_LOGO } from "../../../../shared/print/domain/services/__tests__/paper-logo.fixture.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";

/**
 * **La récupération de contenant**, dernière partie du dossier : les moments
 * figés à l'arrêt, dans l'ordre où on les fait.
 *
 * Les jours sont absolus légitimement : ils ne se comparent qu'entre eux et
 * au calendrier, jamais à l'horloge (exception étroite du §5).
 */
const DAY = "2026-10-08";

function details(overrides: Partial<OrderSheetDetails> = {}): OrderSheetDetails {
  return {
    tradeName: "Hôtel des Trois Ponts",
    legalName: "SAS Trois Ponts",
    pickupLabel: null,
    address: { line1: "3 rue du Four", line2: "", postalCode: "73320", city: "Tignes" },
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
    ...overrides,
  };
}

function order(reference: string, sheet: OrderSheetDetails | null): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: `id-${reference}`,
    rank: 1,
    reference,
    customerLabel: `Client ${reference}`,
    fulfillmentMethod: "delivery",
    destination: "3 rue du Four",
    dueAt: "07:30",
    clientele: null,
    siteId: null,
    offPlan: false,
    sheetDetails: sheet,
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 2, saleUnit: "piece" }],
  };
}

describe("cratePickupsOf", () => {
  it("range par jour puis par heure, le lendemain après la journée, sans les commandes sans contenant", () => {
    const pickups = cratePickupsOf(DAY, [
      order(
        "ORD-3",
        details({
          crate: { mode: "fixed", pickupTime: "08:00", pickupEnd: null, pickupDay: "next_day" },
        }),
      ),
      order(
        "ORD-2",
        details({
          crate: { mode: "deadline", pickupTime: "16:30", pickupEnd: null, pickupDay: "same_day" },
        }),
      ),
      order(
        "ORD-1",
        details({
          crate: { mode: "slot", pickupTime: "11:00", pickupEnd: "12:30", pickupDay: "same_day" },
        }),
      ),
      order("ORD-4", details()),
      order("ORD-5", null),
    ]);

    expect(pickups.map((pickup) => [pickup.day, pickup.moment, pickup.reference])).toEqual([
      [DAY, "11 h 00 – 12 h 30", "ORD-1"],
      [DAY, "avant 16 h 30", "ORD-2"],
      ["2026-10-09", "8 h 00", "ORD-3"],
    ]);
    expect(pickups[0]).toMatchObject({
      tradeName: "Hôtel des Trois Ponts",
      legalName: "SAS Trois Ponts",
      addressLines: ["3 rue du Four", "73320 Tignes"],
    });
  });
});

describe("nextDayOf", () => {
  it.each([
    ["2026-10-08", "2026-10-09"],
    ["2026-10-31", "2026-11-01"],
    ["2026-12-31", "2027-01-01"],
    ["2028-02-28", "2028-02-29"],
    ["2027-02-28", "2027-03-01"],
    ["2100-02-28", "2100-03-01"],
    ["2000-02-28", "2000-02-29"],
  ])("%s → %s", (day, next) => {
    expect(nextDayOf(day)).toBe(next);
  });
});

describe("la partie « Récupération de contenant » du dossier", () => {
  const STAMP: DossierStamp = {
    serviceDay: DAY,
    closedAt: new Date("2026-10-07T18:00:00.000Z"),
    closedBy: null,
    retakenAt: null,
    retakenByName: null,
    printRun: 1,
  };
  const PRINT = {
    logo: PAPER_LOGO,
    colisageUrlOf: () => "",
    colors: new Map<string, string>(),
    resupplyColors: new Map<string, string>(),
    deliveryNotes: new Map(),
  };

  it("ferme le dossier : l'heure, le client et l'adresse, sous le jour", async () => {
    const dossier = dayDossierOf(
      [
        order(
          "ORD-1",
          details({
            crate: { mode: "slot", pickupTime: "14:00", pickupEnd: "16:00", pickupDay: "next_day" },
          }),
        ),
      ],
      new Map(),
    );
    const pages = pdfPages(await renderDayDossierPdf(dossier, STAMP, PRINT));
    const last = pages[pages.length - 1] ?? "";

    expect(last).toContain("Récupération de contenant");
    expect(last).toContain("Vendredi 9 octobre 2026");
    // Le tiret du créneau s'imprime ; l'extraction de texte ne le rend pas.
    expect(last).toContain("14 h 00");
    expect(last).toContain("16 h 00");
    expect(last).toContain("Hôtel des Trois Ponts");
    expect(last).toContain("SAS Trois Ponts");
    expect(last).toContain("73320 Tignes");
  });

  it("n'ajoute aucune page à un lot sans contenant", async () => {
    const dossier = dayDossierOf([order("ORD-1", details())], new Map());
    const pages = pdfPages(await renderDayDossierPdf(dossier, STAMP, PRINT));

    expect(pages.join("\n")).not.toContain("Récupération de contenant");
  });
});
