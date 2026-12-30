import type {
  CatalogItemView,
  FulfillmentWindow,
  OrderSaleUnit,
  PickupOpening,
  PickupSlot,
} from '@lfd/contracts';
import type { ResupplyReceiptLineView } from '@lfd/backoffice-contracts';
import { pickupWindows } from '@lfd/contracts';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';

/**
 * **Le « Retrait immédiat » du comptoir** (plan du jour J, lot L6) — un
 * raccourci, pas un type de commande : retrait, aujourd'hui, au point du
 * comptoir, créneau en cours, prise sur le stock de la vitrine
 * (`supply: "shelf"`, `entryShortcut: "immediate_pickup"`). Ces fonctions
 * pures en dérivent ce que l'écran pré-règle.
 */

/**
 * La nature de la saisie : tout de suite au comptoir (`immediate`), pour une
 * date (`scheduled`, à produire), ou **commande sur stock** (`shelf`) — le
 * commercial prend aujourd'hui sur une vitrine. `shelf` porte un mode, celui
 * de l'acheminement (`fulfillmentMethod`) : en retrait, la vitrine du point
 * où le client passera à une heure dite ; en livraison, celle du point de
 * départ des tournées, que le serveur fige (décidé par Hugo le 2026-12-13).
 */
export type OrderEntryKind = 'immediate' | 'scheduled' | 'shelf';

/**
 * **La nature que la saisie applique vraiment** : le Retrait immédiat n'existe
 * qu'au comptoir, la commande sur stock du commercial qu'en dehors — un
 * brouillon qui porterait l'un hors de sa porte se lit « programmée ».
 */
export function entryKindOf(stored: OrderEntryKind, atCounter: boolean): OrderEntryKind {
  if (stored === 'immediate') {
    return atCounter ? 'immediate' : 'scheduled';
  }
  if (stored === 'shelf') {
    return atCounter ? 'scheduled' : 'shelf';
  }
  return 'scheduled';
}

/** Les créneaux du point qui ne sont pas encore finis à `now` (`HH:mm`). */
export function slotsAheadOf(slots: readonly PickupSlot[], now: string): readonly PickupSlot[] {
  return slots.filter((slot) => slot.end > now);
}

/**
 * **« À partir de » une heure** : la fenêtre va de cette heure à la fin de
 * l'ouverture du point qui la contient — la plus tardive si les deux fenêtres
 * (pro, public) la contiennent. `null` quand le point est fermé à cette heure.
 * Aucune forme nouvelle : le serveur accepte une fenêtre qui tient dans une
 * fenêtre du point (`windowFitsPickup`).
 */
export function fromTimeWindowOf(opening: PickupOpening, time: string): FulfillmentWindow | null {
  const ends = pickupWindows(opening)
    .filter((window) => (window.start ?? '00:00') <= time && time < window.end)
    .map((window) => window.end)
    .sort();
  const end = ends.at(-1);
  return end === undefined ? null : { start: time, end };
}

const QUARTER_MINUTES = 15;
const MINUTES_PER_HOUR = 60;
const LAST_QUARTER = '23:45';

/** Le quart d'heure qui suit `now` (`HH:mm`) — l'heure proposée par « à partir de ». */
export function nextQuarterOf(now: Date): string {
  const minutes = now.getHours() * MINUTES_PER_HOUR + now.getMinutes();
  const next = (Math.floor(minutes / QUARTER_MINUTES) + 1) * QUARTER_MINUTES;
  if (next >= 24 * MINUTES_PER_HOUR) {
    return LAST_QUARTER;
  }
  const hours = `${Math.floor(next / MINUTES_PER_HOUR)}`.padStart(2, '0');
  return `${hours}:${`${next % MINUTES_PER_HOUR}`.padStart(2, '0')}`;
}

/** « aujourd’hui, dimanche 29 novembre » — le jour imposé de la commande sur stock. */
export function todayLabelOf(now: Date): string {
  const day = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now);
  return `aujourd’hui, ${day}`;
}

/** `AAAA-MM-JJ` local. */
export function isoDayOf(instant: Date): string {
  const month = `${instant.getMonth() + 1}`.padStart(2, '0');
  const day = `${instant.getDate()}`.padStart(2, '0');
  return `${instant.getFullYear()}-${month}-${day}`;
}

/** `HH:mm` local. */
export function clockOf(instant: Date): string {
  return `${`${instant.getHours()}`.padStart(2, '0')}:${`${instant.getMinutes()}`.padStart(2, '0')}`;
}

/**
 * Le créneau **en cours** du point : celui qui contient `now` ; à défaut le
 * prochain ; à défaut (après la fermeture) le dernier — le client est devant
 * le comptoir, et le serveur ne juge aucun créneau au comptoir (bâti de L4).
 * `null` seulement quand le point n'a déclaré aucune heure.
 */
export function currentSlotOf(slots: readonly PickupSlot[], now: string): PickupSlot | null {
  const running = slots.find((slot) => (slot.start ?? '') <= now && now < slot.end);
  return running ?? slots.find((slot) => now < slot.end) ?? slots.at(-1) ?? null;
}

/** L'unité d'un article au catalogue — `piece` quand il ne la dit pas. */
function unitOf(item: Pick<CatalogItemView, 'saleUnit'>): OrderSaleUnit {
  return item.saleUnit ?? 'piece';
}

/**
 * Le reste du jour par SKU, dans l'unité où l'article SE VEND aujourd'hui
 * (grammes au poids) : une ligne de stock d'une autre unité ne compte pas.
 * Seuls les restes positifs y entrent.
 */
export function shelfStockBySku(
  stock: readonly ResupplyReceiptLineView[],
  catalogue: readonly Pick<CatalogItemView, 'sku' | 'saleUnit'>[],
): ReadonlyMap<string, number> {
  const units = new Map(catalogue.map((item) => [item.sku, unitOf(item)] as const));
  const left = new Map<string, number>();
  for (const line of stock) {
    if (line.estimatedStock > 0 && units.get(line.sku) === line.saleUnit) {
      left.set(line.sku, line.estimatedStock);
    }
  }
  return left;
}

/** « reste 3 », « reste 1,25 kg ». */
export function shelfHintOf(quantity: number, unit: OrderSaleUnit): string {
  return `reste ${unit === 'weight' ? saleQuantityLabel(quantity, 'weight') : quantity}`;
}

/**
 * Ce que le panier demande au-delà du reste, dit en clair — `null` quand tout
 * tient. Le serveur rejuge sous verrou (`orders.shelf.stock_short`) ; l'écran
 * le dit seulement avant l'envoi.
 */
export function shelfShortageOf(
  lines: readonly { readonly sku: string; readonly name: string; readonly quantity: number }[],
  left: ReadonlyMap<string, number>,
): string | null {
  const short = lines.filter((line) => line.quantity > (left.get(line.sku) ?? 0));
  if (short.length === 0) {
    return null;
  }
  return `Pas assez en vitrine pour : ${short.map((line) => line.name).join(', ')}.`;
}

/**
 * Le catalogue que propose le « Retrait immédiat » : ce qui reste en vitrine,
 * ou tout le catalogue quand le point vend sans le stock reçu (Réglages ›
 * Comptoir) ou que son stock est illisible ; rien pendant la lecture.
 */
export function immediateCatalogueOf<T extends Pick<CatalogItemView, 'sku'>>(
  catalogue: readonly T[],
  left: ReadonlyMap<string, number> | null,
  withoutStock: boolean,
): readonly T[] {
  if (withoutStock) {
    return catalogue;
  }
  return left === null ? [] : catalogue.filter((item) => left.has(item.sku));
}
