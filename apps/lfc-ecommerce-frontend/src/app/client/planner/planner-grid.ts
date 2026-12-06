import type {
  BillingAddressPayload,
  FulfillmentMethod,
  FulfillmentWindow,
  ShopQuotePayload,
} from '@lfd/contracts';
import type {
  PlannedColumnStatus,
  PlannedColumnView,
  PlannedLineCheckView,
  PlannedRoutingView,
  PlannerView,
} from '@lfd/shop-contracts';

import type { ServiceChoice } from '../order-context.store';

/**
 * **La grille du planificateur**, en fonctions pures (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 3.2 et § 4 bis) : les jours en colonnes, une rangée par créneau, et
 * chaque case jour × créneau est un panier.
 *
 * Rien n'est jugé ici : ce qui bloque vient des `checks` du serveur. L'écran
 * ne fait que les ranger par case et par jour.
 */

/** Une ligne d'une case : un article et sa quantité, dans l'unité de l'article. */
export interface PlannerLine {
  readonly sku: string;
  readonly quantity: number;
}

/**
 * **Une commande** d'un jour — une carte de la pile de ce jour, telle que
 * l'écran la tient (décidé par Hugo le 2026-12-06 : chaque commande porte son
 * mode de service et son heure). `columnId` à `null` : rien n'est encore
 * enregistré ; `window` ou `routing` à `null` : le mode et l'heure restent à
 * choisir, et rien ne s'y dépose.
 */
export interface PlannerCell {
  readonly key: string;
  readonly day: string;
  readonly window: FulfillmentWindow | null;
  readonly routing: PlannerRouting | null;
  readonly columnId: string | null;
  readonly version: number | null;
  readonly status: PlannedColumnStatus;
  readonly lines: readonly PlannerLine[];
  readonly convertsAt: string | null;
  readonly orderId: string | null;
  readonly refusal: { readonly cause: string; readonly reason: string } | null;
  /**
   * D'où vient la commande : du planificateur, ou passée directement en
   * boutique (lecture seule, montrée dans la pile de son jour).
   */
  readonly origin: 'planned' | 'direct';
  /** Où en est une commande directe, dans les mots du commerce ; absent d'une commande planifiée. */
  readonly directStatus?: PlannerDirectStatus;
}

/** Le statut servi d'une commande directe. */
export type PlannerDirectStatus = PlannerView['directOrders'][number]['status'];

/** La clé d'un créneau : `07:00-09:00`, ou `-09:00` sans borne basse. */
export function windowKey(window: FulfillmentWindow): string {
  return `${window.start ?? ''}-${window.end}`;
}

/**
 * La clé d'une commande qui a son créneau : le jour et le créneau — le serveur
 * n'en tient qu'une par jour et par créneau.
 */
export function cellKey(day: string, window: FulfillmentWindow): string {
  return `${day}|${windowKey(window)}`;
}

/** Le lendemain d'un jour `AAAA-MM-JJ`, compté en UTC : une date nue n'a pas de fuseau. */
export function nextDay(day: string): string {
  return shiftDay(day, 1);
}

/** Le jour `n` jours plus tard (ou plus tôt si `n` est négatif), compté en UTC. */
export function shiftDay(day: string, n: number): string {
  const instant = new Date(`${day}T12:00:00.000Z`);
  instant.setUTCDate(instant.getUTCDate() + n);
  return instant.toISOString().slice(0, 10);
}

/**
 * **Le premier jour qu'on peut encore ajouter**, entre `from` et `limit`
 * compris, hors des jours déjà affichés — ou `null` s'il n'y en a plus (ou
 * pas d'horizon connu).
 */
export function firstFreeDay(
  from: string,
  limit: string | null,
  shown: readonly string[],
): string | null {
  if (limit === null || from === '') {
    return null;
  }
  const taken = new Set(shown);
  for (let day = from; day <= limit; day = nextDay(day)) {
    if (!taken.has(day)) {
      return day;
    }
  }
  return null;
}

/**
 * **Un jour choisi s'ajoute-t-il ?** Une date `AAAA-MM-JJ`, dans les bornes,
 * et pas déjà affichée : le jour s'ajoute seul, sans ceux d'avant.
 */
export function canAddDay(
  day: string,
  from: string,
  limit: string | null,
  shown: readonly string[],
): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/u.test(day) &&
    limit !== null &&
    day >= from &&
    day <= limit &&
    !shown.includes(day)
  );
}

/** Les créneaux triés par heure de fin, puis de début. */
export function sortWindows(windows: readonly FulfillmentWindow[]): readonly FulfillmentWindow[] {
  return [...windows].sort(
    (a, b) => a.end.localeCompare(b.end) || (a.start ?? '').localeCompare(b.start ?? ''),
  );
}

/** Les créneaux distincts, dans l'ordre de la journée. */
export function distinctWindows(
  windows: readonly FulfillmentWindow[],
): readonly FulfillmentWindow[] {
  const seen = new Map<string, FulfillmentWindow>();
  for (const window of windows) {
    seen.set(windowKey(window), { start: window.start, end: window.end });
  }
  return sortWindows([...seen.values()]);
}

/** La clé d'une commande enregistrée sans créneau : le jour et sa colonne. */
export function columnKey(day: string, columnId: string): string {
  return `${day}|@${columnId}`;
}

/**
 * La commande d'une colonne du serveur. Une colonne encore sans acheminement
 * se clé par son identifiant : elle n'a pas de créneau.
 */
export function cellOfColumn(column: PlannedColumnView): PlannerCell {
  const routing = column.routing;
  return {
    key: routing === null ? columnKey(column.day, column.id) : cellKey(column.day, routing.window),
    day: column.day,
    window: routing?.window ?? null,
    routing: routing === null ? null : routingOfColumn(routing),
    columnId: column.id,
    version: column.version,
    status: column.status,
    lines: column.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
    convertsAt: column.convertsAt,
    orderId: column.orderId,
    refusal: column.refusal,
    origin: 'planned',
  };
}

/** Une commande sans rien d'enregistré. */
export function draftCell(
  key: string,
  day: string,
  window: FulfillmentWindow | null,
  routing: PlannerRouting | null,
): PlannerCell {
  return {
    key,
    day,
    window,
    routing,
    columnId: null,
    version: null,
    status: 'draft',
    lines: [],
    convertsAt: null,
    orderId: null,
    refusal: null,
    origin: 'planned',
  };
}

/** Le mode et l'heure sont choisis : la commande peut s'ouvrir et se chiffrer. */
export function isReady(
  cell: PlannerCell,
): cell is PlannerCell & { window: FulfillmentWindow; routing: PlannerRouting } {
  return cell.window !== null && cell.routing !== null;
}

/** Toutes les colonnes de la vue, à plat. */
export function columnsOf(view: PlannerView): readonly PlannedColumnView[] {
  return view.days.flatMap((day) => day.columns);
}

/**
 * **Une case s'écrit-elle encore ?** En brouillon, et avant son instant de
 * gel. Le serveur juge quand même : une écriture refusée recharge la case.
 */
export function isEditable(cell: PlannerCell, now: Date): boolean {
  if (cell.status !== 'draft') {
    return false;
  }
  return cell.convertsAt === null || now.getTime() < new Date(cell.convertsAt).getTime();
}

/** Ce que le serveur dit d'une ligne enregistrée dans une colonne. */
export function lineCheckOf(
  checks: readonly PlannedLineCheckView[],
  columnId: string | null,
  sku: string,
): PlannedLineCheckView | null {
  if (columnId === null) {
    return null;
  }
  return checks.find((check) => check.columnId === columnId && check.sku === sku) ?? null;
}

/**
 * **Pourquoi un article ne passe pas ce jour-là**, s'il ne passe pas — la
 * phrase du refus réel, ou `null`.
 *
 * Seul ce qui tient à l'article et au jour grise (`quantityIndependent`,
 * § 4 bis) : un plafond par commande se règle après le dépôt. La réponse sert
 * le glisser comme le menu « Ajouter à… / Déplacer vers… ».
 */
export function dayRefusalOf(
  checks: readonly PlannedLineCheckView[],
  sku: string,
  day: string,
): string | null {
  const blocked = checks.find(
    (check) =>
      check.sku === sku &&
      check.day === day &&
      check.quantityIndependent &&
      check.blocking !== null,
  );
  return blocked?.blocking?.reason ?? null;
}

/**
 * **Les jours où aucun favori ne passe** — un jour fermé : la raison est la
 * même pour tous. Sans favori, rien ne permet de le dire : aucun jour.
 */
export function daysClosedForAll(
  checks: readonly PlannedLineCheckView[],
  favorites: readonly string[],
  days: readonly string[],
): readonly string[] {
  return favorites.length === 0
    ? []
    : days.filter((day) => favorites.every((sku) => dayRefusalOf(checks, sku, day) !== null));
}

/**
 * **Le plus proche `closesAt` encore à venir** — l'instant où ce qui bloque
 * peut changer, et où l'écran relit la vérification (§ 4 bis). `null` s'il
 * n'y en a aucun.
 */
export function nearestClose(checks: readonly PlannedLineCheckView[], now: Date): Date | null {
  let nearest: number | null = null;
  for (const check of checks) {
    if (check.closesAt === null) {
      continue;
    }
    const at = new Date(check.closesAt).getTime();
    if (at > now.getTime() && (nearest === null || at < nearest)) {
      nearest = at;
    }
  }
  return nearest === null ? null : new Date(nearest);
}

/** Les SKU bloquants d'une case, selon le serveur. */
export function blockingSkusOf(
  checks: readonly PlannedLineCheckView[],
  cell: PlannerCell,
): readonly string[] {
  return cell.lines
    .map((line) => line.sku)
    .filter((sku) => lineCheckOf(checks, cell.columnId, sku)?.blocking != null);
}

/** Les lignes après avoir posé `quantity` sur `sku` ; zéro retire la ligne. */
export function withQuantity(
  lines: readonly PlannerLine[],
  sku: string,
  quantity: number,
): readonly PlannerLine[] {
  if (quantity <= 0) {
    return lines.filter((line) => line.sku !== sku);
  }
  if (lines.some((line) => line.sku === sku)) {
    return lines.map((line) => (line.sku === sku ? { sku, quantity } : line));
  }
  return [...lines, { sku, quantity }];
}

/** L'acheminement du planificateur, sans son créneau : le créneau est la rangée. */
export interface PlannerRouting {
  readonly method: FulfillmentMethod;
  readonly deliveryAddress: BillingAddressPayload | null;
  readonly pickupAddressId: string | null;
}

/** La demande de devis d'une commande : ses lignes, son acheminement, son jour et son créneau. */
export function quotePayload(
  cell: PlannerCell,
  routing: PlannerRouting,
  window: FulfillmentWindow,
): ShopQuotePayload {
  const fulfillment: ShopQuotePayload['fulfillment'] =
    routing.method === 'delivery' && routing.deliveryAddress !== null
      ? { method: 'delivery', codePostal: routing.deliveryAddress.codePostal }
      : { method: 'pickup', pickupAddressId: routing.pickupAddressId };
  return {
    lines: cell.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
    fulfillment,
    requestedDeliveryDate: cell.day,
    requestedWindow: window,
  };
}

/** L'acheminement d'une colonne, sans son créneau. */
export function routingOfColumn(routing: PlannedRoutingView): PlannerRouting {
  const { method, deliveryAddress, pickupAddressId } = routing;
  return { method, deliveryAddress, pickupAddressId };
}

/** L'acheminement du mode de service choisi dans la boutique, ou `null`. */
export function routingOfChoice(choice: ServiceChoice | null): PlannerRouting | null {
  if (choice === null) {
    return null;
  }
  return choice.mode === 'pickup'
    ? { method: 'pickup', deliveryAddress: null, pickupAddressId: choice.pickupAddressId }
    : { method: 'delivery', deliveryAddress: choice.deliveryAddress, pickupAddressId: null };
}

/** L'acheminement complet d'une case : celui de sa rangée, sur son créneau. */
export function routingAt(routing: PlannerRouting, window: FulfillmentWindow): PlannedRoutingView {
  return { ...routing, window };
}

/**
 * **Ce jour a-t-il déjà une commande sur ce créneau ?** — hors `exceptKey`,
 * celle qu'on change. Le serveur tient l'unicité (société, jour, créneau)
 * quel que soit le mode.
 */
export function isWindowTaken(
  cells: readonly PlannerCell[],
  day: string,
  window: FulfillmentWindow,
  exceptKey: string | null,
): boolean {
  const key = windowKey(window);
  return cells.some(
    (cell) =>
      cell.day === day &&
      cell.key !== exceptKey &&
      cell.window !== null &&
      windowKey(cell.window) === key,
  );
}

/** L'adresse postale d'une adresse du carnet, telle que l'acheminement la recopie. */
export function postalOf(address: BillingAddressPayload): BillingAddressPayload {
  const { label, ligne1, ligne2, codePostal, ville, pays } = address;
  return { label, ligne1, ligne2, codePostal, ville, pays };
}

/** Deux adresses désignent-elles le même lieu ? (Le libellé ne compte pas.) */
export function samePlace(a: BillingAddressPayload, b: BillingAddressPayload): boolean {
  return (
    a.ligne1 === b.ligne1 &&
    a.ligne2 === b.ligne2 &&
    a.codePostal === b.codePostal &&
    a.ville === b.ville &&
    a.pays === b.pays
  );
}
