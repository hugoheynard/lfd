import type { EventSaleUnit } from "../../../event/domain/entities/event-line.js";
import { lineQuantityText } from "../../../purchase-order/domain/services/purchase-order-wording.js";
import type {
  PurchaseOrderContent,
  PurchaseOrderLine,
} from "../../../purchase-order/domain/value-objects/purchase-order-content.js";

/** Un article du bon, à mettre au panier. */
export interface SupplyBasketLine {
  readonly sku: string;
  readonly label: string;
  readonly saleUnit: EventSaleUnit;
  /** En grammes pour un produit vendu au poids. */
  readonly quantity: number;
  readonly note: string | null;
}

/** Une ligne à transmettre au fournil à la main. */
export interface SupplyLeftOut {
  readonly label: string;
  readonly quantity: string;
  readonly note: string | null;
  readonly reason: "free" | "off_shelf";
}

export interface SupplyBasket {
  readonly lines: readonly SupplyBasketLine[];
  readonly leftOut: readonly SupplyLeftOut[];
}

/**
 * **Le panier d'un bon**, jugé contre le rayon public d'aujourd'hui (SKU → unité de
 * vente). Une commande n'a qu'une ligne par article : deux lignes du bon pour le même
 * produit s'additionnent. Un produit qui ne se vend plus dans l'unité du bon reste
 * dehors — trois pièces ne sont pas trois grammes.
 */
export function supplyBasket(
  lines: readonly PurchaseOrderLine[],
  shelf: ReadonlyMap<string, EventSaleUnit>,
): SupplyBasket {
  const basket = new Map<string, SupplyBasketLine>();
  const leftOut: SupplyLeftOut[] = [];
  for (const line of lines) {
    const { item, label, quantity, note } = line;
    if (item.kind === "free" || shelf.get(item.sku) !== item.saleUnit) {
      const reason = item.kind === "free" ? "free" : "off_shelf";
      leftOut.push({ label, quantity: lineQuantityText(line), note, reason });
      continue;
    }
    const { sku, saleUnit } = item;
    const held = basket.get(sku);
    basket.set(sku, {
      sku,
      label: held?.label ?? label,
      saleUnit,
      quantity: (held?.quantity ?? 0) + quantity,
      note: joinedNotes(held?.note ?? null, note),
    });
  }
  return { lines: [...basket.values()], leftOut };
}

/**
 * **La note proposée** : « Réveillon — commandé par CRAZEATIVITY », puis une ligne par
 * précision des articles commandés, qu'une commande ne porte pas sur ses lignes. Au-delà
 * de ce qu'elle accepte, les précisions entières qui tiennent, dans l'ordre, et un renvoi
 * au bon : une précision coupée tromperait le fournil.
 */
export function supplyOrderNote(
  bon: Pick<PurchaseOrderContent, "eventName" | "organizerName"> & { readonly number: string },
  lines: readonly Pick<SupplyBasketLine, "label" | "note">[],
  maxLength: number,
): string {
  const { eventName, organizerName, number } = bon;
  const headline =
    organizerName === null ? eventName : `${eventName} — commandé par ${organizerName}`;
  const details = lines.flatMap(({ label, note }) => (note === null ? [] : [`${label} : ${note}`]));
  const whole = [headline, ...details].join("\n");
  if (whole.length <= maxLength) {
    return whole;
  }
  const rest = `\n… (suite sur le bon ${number})`;
  let kept = headline.slice(0, maxLength);
  for (const detail of details) {
    const longer = `${kept}\n${detail}`;
    if (longer.length + rest.length > maxLength) {
      break;
    }
    kept = longer;
  }
  return kept.length + rest.length <= maxLength ? kept + rest : kept;
}

function joinedNotes(first: string | null, second: string | null): string | null {
  return first === null || second === null ? (first ?? second) : `${first} ; ${second}`;
}
