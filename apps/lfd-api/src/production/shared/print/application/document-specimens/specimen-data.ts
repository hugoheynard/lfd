import { addDays, instantToLocal } from "@lfd/contracts";

import type { ProductionOrderSnapshot } from "../../../../day/index.js";

/**
 * **Les données d'exemple de la fiche d'atelier** — la planche des documents
 * de la Comptabilité (`documentation/comptabilite/planche-des-documents.md`).
 *
 * 🔴 **Elles ne sont JAMAIS persistées** : aucune journée ne les porte, aucun
 * dépôt ne les reçoit, la fiche rendue n'est pas archivée.
 *
 * Ce sont les articles du bon d'exemple du commerce, recopiés et non importés :
 * le fournil ne lit pas le commerce (`CLAUDE.md` §3). Si l'un change, l'autre
 * se met à jour à la main — c'est une planche, pas un contrat.
 */
export const SPECIMEN_ORDER: ProductionOrderSnapshot = {
  packed: null,
  orderId: "specimen-order",
  rank: 1,
  reference: "EXEMPLE-0001",
  customerLabel: "EXEMPLE — Hôtel des Trois Ponts",
  fulfillmentMethod: "delivery",
  destination: "EXEMPLE — 1 rue des Trois Ponts, 73150 Val d'Isère",
  dueAt: "07:00",
  clientele: "pro",
  siteId: null,
  offPlan: false,
  lines: [
    // Une ligne à options (`catalogue/plan-options-de-commande.md`, § 3.4) :
    // « Tranchage : 12 × tranché » doit se lire sous le nom.
    {
      sku: "EXEMPLE-BAG",
      productName: "Baguette tradition",
      quantity: 40,
      saleUnit: "piece",
      options: [{ groupName: "Tranchage", choiceLabel: "tranché", quantity: 12 }],
    },
    { sku: "EXEMPLE-CRO", productName: "Croissant pur beurre", quantity: 60, saleUnit: "piece" },
    { sku: "EXEMPLE-PAC", productName: "Pain au chocolat", quantity: 30, saleUnit: "piece" },
    { sku: "EXEMPLE-TAS", productName: "Tasse La Folie Coffee", quantity: 2, saleUnit: "piece" },
    // Un article au poids sur la planche (P6 de `pricing/vente-au-poids.md`) :
    // « 1,25 kg » doit se lire sur la fiche, le compte et le dossier.
    { sku: "EXEMPLE-SAU", productName: "Saumon gravlax", quantity: 1250, saleUnit: "weight" },
    // Un article sur mesure (`catalogue/le-sur-mesure.md`, M3) :
    // « SUR MESURE » doit se lire sur la fiche, le compte et le dossier.
    {
      sku: "EXEMPLE-ENT",
      productName: "Entremets signature",
      quantity: 1,
      saleUnit: "piece",
      madeToOrder: true,
    },
  ],
  // Le bon figé à l'arrêt, tel que le commerce le résout — avec la référence
  // de commande du client, pour qu'on voie où elle s'imprime (plan
  // `reference-de-commande-du-client.md`, § 4).
  sheetDetails: {
    tradeName: "EXEMPLE — Hôtel des Trois Ponts",
    legalName: "EXEMPLE — SAS des Trois Ponts",
    pickupLabel: null,
    address: {
      line1: "EXEMPLE — 1 rue des Trois Ponts",
      line2: "",
      postalCode: "73150",
      city: "Val d'Isère",
    },
    window: { start: "07:00", end: "08:30" },
    contact: { source: "order", name: "EXEMPLE Réception", phone: "04 00 00 00 00" },
    signatureRequired: true,
    note: "",
    recurring: false,
    externalOrderNumber: "PO-EXEMPLE-0778",
    crate: null,
    customerPhone: "04 00 00 00 00",
    settlement: { kind: "account", label: "Au compte" },
    addressNote: "EXEMPLE — Sonner à la réception, entrée de service à gauche.",
    procedure: [{ title: "Quai", body: "EXEMPLE — Déposer les bacs au quai, côté cuisine." }],
  },
};

/** La journée de service de l'exemple : le lendemain de `now`, à Paris. */
export function specimenServiceDay(now: Date): string {
  return addDays(instantToLocal(now).day, 1);
}
