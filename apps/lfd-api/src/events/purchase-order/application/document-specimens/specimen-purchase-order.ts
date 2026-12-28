import { instantToLocal } from "@lfd/contracts";

import type { PurchaseOrderState } from "../../domain/entities/purchase-order.js";
import type {
  PurchaseOrderContent,
  PurchaseOrderLine,
} from "../../domain/value-objects/purchase-order-content.js";

const DAY_MS = 86_400_000;
const free = (unit: string) => ({ kind: "free", unit }) as const;
const piece = (sku: string) => ({ kind: "article", sku, saleUnit: "piece" }) as const;

const FIRST_LINES: readonly PurchaseOrderLine[] = [
  line("l1", "Pains", "Pain Nordique", 14, piece("PAI-014-1"), "dont 2 tranchés"),
  line("l2", "Pains", "Boules", 42, free("pièce"), "14 de chaque sorte"),
  line("l3", "Buffet salé", "Pizzas rondes", 4, free("pièce"), null),
  line("l4", "Buffet salé", "Tomme de Savoie", 1500, {
    kind: "article",
    sku: "FRO-002-1",
    saleUnit: "weight",
  }),
  line("l5", "Buffet dessert", "Tartelettes citron", 60, piece("PAT-031-1"), null),
];

/**
 * Un bon d'exemple à notre atelier et sa version 2, commandés par une autre entité et
 * livrés chez une personne fictive : une ligne
 * passe de 4 à 80, une autre se retire, une s'ajoute, l'heure avance. Jamais écrits.
 */
export function specimenPurchaseOrders(now: Date): {
  readonly first: PurchaseOrderState;
  readonly second: PurchaseOrderState;
} {
  const first: PurchaseOrderContent = {
    eventName: "EXEMPLE — Réveillon",
    organizerName: "Restaurant d'exemple",
    orderName: "Buffet du soir",
    day: instantToLocal(new Date(now.getTime() + 3 * DAY_MS)).day,
    time: "18:00",
    handover: { method: "delivery" },
    supplierName: "Atelier d'exemple",
    lines: FIRST_LINES,
  };
  const second: PurchaseOrderContent = {
    ...first,
    time: "17:30",
    lines: [
      ...FIRST_LINES.filter(({ lineId }) => lineId !== "l5").map((kept) =>
        kept.lineId === "l3" ? { ...kept, label: "Mini pizzas", quantity: 80 } : kept,
      ),
      line("l6", "Buffet dessert", "Bûche aux marrons", 3, free("bûche"), "12 parts chacune"),
    ],
  };
  return {
    first: version(1, "replaced", first, new Date(now.getTime() - DAY_MS)),
    second: version(2, "issued", second, now),
  };
}

function version(
  rank: number,
  status: "issued" | "replaced",
  content: PurchaseOrderContent,
  issuedAt: Date,
): PurchaseOrderState {
  return {
    id: `exemple-${String(rank)}`,
    orderId: "exemple",
    supplierId: "exemple",
    number: `BC-${content.day.slice(0, 4)}-9999`,
    version: rank,
    status,
    content,
    recipient: {
      kind: "known",
      name: "EXEMPLE — Marie Dupont",
      phone: "06 00 00 00 00",
      address: {
        label: "Chalet d'exemple",
        ligne1: "1 rue de l'Exemple",
        ligne2: "",
        codePostal: "73150",
        ville: "Val d'Isère",
        pays: "France",
      },
    },
    issuedBy: "exemple",
    issuedAt,
    closedBy: null,
    closedAt: null,
  };
}

function line(
  lineId: string,
  section: string,
  label: string,
  quantity: number,
  item: PurchaseOrderLine["item"],
  note: string | null = null,
): PurchaseOrderLine {
  return { lineId, section, label, quantity, item, note };
}
