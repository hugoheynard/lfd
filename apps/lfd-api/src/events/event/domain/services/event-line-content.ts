import type { EventLineContent, EventLineItem, EventSaleUnit } from "../entities/event-line.js";
import {
  EventLineArticleNotFoundError,
  EventLineArticleSupplierError,
  EventLineSupplierArchivedError,
  EventLineSupplierNotFoundError,
  InvalidEventLineError,
} from "../errors/event-line-errors.js";

/** Le mot d'une ligne libre dont personne n'a précisé l'unité. */
export const DEFAULT_LINE_UNIT = "pièce";

/** La place que la base garde à une quantité (`INTEGER`). */
const QUANTITY_MAX = 2_147_483_647;

/** Une ligne demandée. L'unité d'un produit du catalogue ne se reçoit pas. */
export interface EventLineRequest {
  readonly id: string;
  /** L'identifiant vient d'être donné : la ligne n'existe pas encore. */
  readonly isNew: boolean;
  readonly section: string | null;
  readonly label: string;
  readonly sku: string | null;
  readonly quantity: number;
  readonly unit: string | null;
  readonly note: string | null;
  readonly incomplete: boolean;
  readonly supplierId: string | null;
}

/** Un fournisseur, tel que la liste le tient au moment du geste. */
export interface EventLineSupplier {
  readonly name: string;
  readonly isWorkshop: boolean;
  readonly isArchived: boolean;
}

/** Ce que le catalogue et la liste des fournisseurs répondent au moment du geste. */
export interface EventLineSources {
  /** SKU → unité de vente ; un SKU absent n'est pas, ou plus, au catalogue. */
  readonly saleUnits: ReadonlyMap<string, EventSaleUnit>;
  readonly suppliers: ReadonlyMap<string, EventLineSupplier>;
}

/**
 * **Juge une ligne demandée** et rend ce qui s'en garde. `current` est ce que la
 * ligne disait déjà : un produit retiré ou un fournisseur archivé depuis y reste,
 * il ne se choisit plus. Sans cette tolérance, un produit retiré bloquerait
 * l'enregistrement de toutes les autres lignes.
 */
export function judgedLine(
  request: EventLineRequest,
  rank: number,
  current: EventLineContent | null,
  sources: EventLineSources,
): EventLineContent {
  const label = request.label.trim();
  const line = `la ligne ${String(rank)}${label === "" ? "" : ` (« ${label} »)`}`;
  if (label === "") {
    throw new InvalidEventLineError(line, "elle n'a pas de libellé — dites ce qu'il faut préparer");
  }
  assertQuantity(request.quantity, line);
  const supplier = chosenSupplier(request, line, current, sources);
  return {
    section: blankToNull(request.section),
    label,
    item: countedItem(request, line, current, sources, supplier),
    quantity: request.quantity,
    note: blankToNull(request.note),
    incomplete: request.incomplete,
    supplierId: request.supplierId,
  };
}

function assertQuantity(quantity: number, line: string): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new InvalidEventLineError(line, "sa quantité doit être un nombre entier, d'au moins 1");
  }
  if (quantity > QUANTITY_MAX) {
    throw new InvalidEventLineError(line, "sa quantité est trop grande — vérifiez-la");
  }
}

function chosenSupplier(
  request: EventLineRequest,
  line: string,
  current: EventLineContent | null,
  sources: EventLineSources,
): EventLineSupplier | null {
  if (request.supplierId === null) {
    return null;
  }
  const supplier = sources.suppliers.get(request.supplierId);
  if (supplier === undefined) {
    throw new EventLineSupplierNotFoundError(line);
  }
  if (supplier.isArchived && current?.supplierId !== request.supplierId) {
    throw new EventLineSupplierArchivedError(line, supplier.name);
  }
  return supplier;
}

function countedItem(
  request: EventLineRequest,
  line: string,
  current: EventLineContent | null,
  sources: EventLineSources,
  supplier: EventLineSupplier | null,
): EventLineItem {
  const { sku } = request;
  if (sku === null) {
    return { kind: "free", unit: blankToNull(request.unit) ?? DEFAULT_LINE_UNIT };
  }
  if (supplier?.isWorkshop !== true) {
    throw new EventLineArticleSupplierError(line);
  }
  if (current?.item.kind === "article" && current.item.sku === sku) {
    return current.item;
  }
  const saleUnit = sources.saleUnits.get(sku);
  if (saleUnit === undefined) {
    throw new EventLineArticleNotFoundError(line, sku);
  }
  return { kind: "article", sku, saleUnit };
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}
