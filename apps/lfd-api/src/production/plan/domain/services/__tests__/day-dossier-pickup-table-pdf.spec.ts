import { dayDossierFrom } from "../day-dossier.js";
import { renderDayDossierPdf } from "../day-dossier-pdf.js";
import { WHOLE_DOSSIER } from "../day-dossier-selection.js";
import type { Buffer } from "node:buffer";

import type { DossierPublicPickupLayout } from "@lfd/backoffice-contracts";

import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import type { DeliveryNoteDrawing } from "../../../../channels/commerce/planned-delivery-notes.reader.js";
import { PAPER_LOGO } from "../../../../shared/print/domain/services/__tests__/paper-logo.fixture.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";
import { croissants, publicDetails, publicPickup } from "./pickup-table-fixtures.js";

/** Le texte des pages, les retours à la ligne d'un titre long recollés. */
function textPages(pdf: Buffer): readonly string[] {
  return pdfPages(pdf).map((page) => page.replace(/\s+/gu, " "));
}

/**
 * **Le tableau des retraits particuliers, en PDF**. Les instants ne sont que
 * recopiés dans le pied — rien ne les compare à l'horloge (exception étroite
 * du §5).
 */
const STAMP = {
  serviceDay: "2026-12-24",
  closedAt: new Date("2026-12-23T18:00:00.000Z"),
  retakenAt: null,
  closedBy: null,
  retakenByName: null,
  printRun: 1,
};
const SOURCE = { mode: "shelf" as const, shelves: new Map() };

/** Un BL qui écrit son nom : on le reconnaît dans le texte. */
const NOTE: DeliveryNoteDrawing = (doc) => {
  doc.text("BON DE LIVRAISON", 50, 50);
};

function rendered(orders: readonly ProductionOrderSnapshot[], layout: DossierPublicPickupLayout) {
  const dossier = dayDossierFrom(orders, SOURCE, [], false, "quantity", "reference", layout);
  return renderDayDossierPdf(
    dossier,
    STAMP,
    {
      logo: PAPER_LOGO,
      colisageUrlOf: () => "",
      colors: new Map(),
      resupplyColors: new Map(),
      deliveryNotes: new Map(orders.map((order) => [order.orderId, NOTE])),
    },
    [],
    { selection: WHOLE_DOSSIER, notice: null },
  );
}

const PRO: ProductionOrderSnapshot = {
  ...publicPickup("ORD-9", "Boutique Centre", null),
  clientele: "pro",
  customerLabel: "Hôtel du Lac",
};

describe("renderDayDossierPdf — le tableau des retraits particuliers", () => {
  it("une page par point de retrait, une ligne par commande, sans fiche ni BL pour elles", async () => {
    const orders = [
      publicPickup(
        "ORD-1",
        "Boutique Centre",
        publicDetails("Durand", { start: "09:30", end: "10:00" }, { note: "Bougie 7 ans" }),
      ),
      publicPickup("ORD-2", "Boutique Village", publicDetails("Martin", null)),
      PRO,
    ];

    const pages = textPages(await rendered(orders, "table"));
    // Le tiret du titre n'est pas relu par `pdf-text` (hors ASCII) : le titre
    // se reconnaît à ses deux moitiés.
    const titled = (site: string) =>
      pages.find((page) => page.includes(site) && page.includes("retraits particuliers"));
    const centre = titled("Boutique Centre");
    const village = titled("Boutique Village");

    for (const text of ["TÉLÉPHONE", "RÈGLEMENT", "RETIRÉ", "Durand", "ORD-1", "06 12 34 56 78"]) {
      expect(centre).toContain(text);
    }
    expect(centre).toContain("Bougie 7 ans");
    expect(centre).toContain("À PRÉPARER POUR CE POINT DE RETRAIT");
    expect(village).toContain("Martin");
    // Seul le pro garde sa fiche et son BL (deux exemplaires).
    expect(pages.filter((page) => page.includes("Fiche de commande"))).toHaveLength(1);
    expect(pages.filter((page) => page.includes("BON DE LIVRAISON"))).toHaveLength(2);
  });

  it("au format « tableau et BL », leurs BL suivent le tableau, toujours sans fiche", async () => {
    const orders = [
      publicPickup("ORD-1", "Boutique Centre", null),
      publicPickup("ORD-2", "Boutique Village", null),
      PRO,
    ];

    const pages = textPages(await rendered(orders, "table_and_notes"));
    const lastTable = pages.findLastIndex((page) => page.includes("retraits particuliers"));
    const after = pages.slice(lastTable + 1);

    expect(pages.filter((page) => page.includes("Fiche de commande"))).toHaveLength(1);
    // Deux exemplaires chacun, comme le BL d'une commande en fiche.
    expect(after.filter((page) => page.includes("BON DE LIVRAISON"))).toHaveLength(4);
    expect(pages.filter((page) => page.includes("BON DE LIVRAISON"))).toHaveLength(6);
  });

  it("au format fiches, rien ne change : une fiche et ses BL par commande", async () => {
    const pages = textPages(
      await rendered(
        [publicPickup("ORD-1", "Boutique Centre", publicDetails("Durand", null))],
        "sheets",
      ),
    );

    expect(pages.some((page) => page.includes("retraits particuliers"))).toBe(false);
    expect(pages.filter((page) => page.includes("Fiche de commande"))).toHaveLength(1);
  });

  it("déborde sur une page de plus, en-tête des colonnes répété, sans couper une ligne", async () => {
    const orders = Array.from({ length: 40 }, (_, index) =>
      publicPickup(
        `ORD-${String(index + 100)}`,
        "Boutique Centre",
        publicDetails(`Client ${String(index + 100)}`, { start: "10:00", end: "11:00" }),
        [croissants(2), { sku: "PAI-001", productName: "Pain", quantity: 1, saleUnit: "piece" }],
      ),
    );

    const pages = textPages(await rendered(orders, "table")).filter((page) =>
      page.includes("retraits particuliers"),
    );

    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page).toContain("TÉLÉPHONE");
    }
    // Chaque commande sort une fois, en entier, sur une seule page.
    for (const order of orders) {
      expect(pages.filter((page) => page.includes(order.reference))).toHaveLength(1);
    }
    expect(pages.join("")).not.toContain("(suite)");
  });

  it("une ligne plus haute qu'une page continue sur la suivante, marquée (suite)", async () => {
    const lines = Array.from({ length: 90 }, (_, index) => ({
      sku: `SKU-${String(index)}`,
      productName: `Produit ${String(index)}`,
      quantity: 1,
      saleUnit: "piece" as const,
    }));
    const pages = textPages(
      await rendered(
        [publicPickup("ORD-1", "Boutique Centre", publicDetails("Durand", null), lines)],
        "table",
      ),
    ).filter((page) => page.includes("retraits particuliers"));

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1]).toContain("Durand (suite)");
  });
});
