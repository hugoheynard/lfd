import type {
  EventLineRequest,
  EventLineSources,
  EventLineSupplier,
} from "../../services/event-line-content.js";
import type { EventSaleUnit } from "../event-line.js";

/** Une ligne libre neuve, sans fournisseur. */
export function lineRequest(over: Partial<EventLineRequest> = {}): EventLineRequest {
  return {
    id: "l1",
    isNew: true,
    section: null,
    label: "Plateau",
    sku: null,
    quantity: 2,
    unit: null,
    note: null,
    incomplete: false,
    supplierId: null,
    ...over,
  };
}

const SUPPLIERS: readonly (readonly [string, EventLineSupplier])[] = [
  ["atelier", { name: "LFC", isWorkshop: true, isArchived: false }],
  ["cuisine", { name: "Cuisine", isWorkshop: false, isArchived: false }],
];

/** L'atelier et une cuisine en vigueur ; un croissant à la pièce, une tomme au poids. */
export function lineSources(
  over: {
    readonly saleUnits?: readonly (readonly [string, EventSaleUnit])[];
    readonly archived?: string;
  } = {},
): EventLineSources {
  return {
    saleUnits: new Map(
      over.saleUnits ?? [
        ["VIE-001", "piece"],
        ["TOM-001", "weight"],
      ],
    ),
    suppliers: new Map(
      SUPPLIERS.map(([id, supplier]) => [
        id,
        { ...supplier, isArchived: supplier.isArchived || id === over.archived },
      ]),
    ),
  };
}
