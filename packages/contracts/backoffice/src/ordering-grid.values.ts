import type { CustomerAudience } from "@lfd/contracts";
import { deliveryOpenTo, type DeliveryAvailabilityView } from "@lfd/contracts";
import { ordersOpenTo, type OrderOpeningView } from "@lfd/contracts";
import type { SameDayPublicSelection } from "./order-cutoff-settings.js";
import type { DiscountAudiences } from "@lfd/contracts";
import { pickupOpenTo } from "@lfd/contracts";
import {
  sameDayDoorOf,
  sameDayOpenTo,
  type SameDayDoor,
  type SameDayDoorSettings,
} from "./same-day-doors.values.js";

/**
 * **Qui commande, et sous quelle forme** — la grille de la page « Qui
 * commande » du back-office, sans zod
 * (`documentation/commandes/passation/qui-commande.md`).
 *
 * Elle n'a pas de règle à elle : chaque case appelle les prédicats que la
 * passation appelle (`ordersOpenTo`, `deliveryOpenTo`, `pickupOpenTo`,
 * `sameDayOpenTo`). Ce qu'elle écrit une seconde fois, c'est l'ASSEMBLAGE —
 * quels prédicats valent pour quelle case, et les règles du code qui ne sont
 * pas des réglages. Sa table de cas le tient ; une case que le serveur refuse
 * alors que la grille la dit ouverte est un bug de la grille.
 */

/** Qui saisit, pour quelle clientèle : les cinq colonnes. */
export const ORDERING_GRID_COLUMNS = [
  "particular_online",
  "particular_staff",
  "pro_online",
  "pro_commercial",
  "pro_counter",
] as const;
export type OrderingGridColumn = (typeof ORDERING_GRID_COLUMNS)[number];

/** Sous quelle forme : les cinq lignes. */
export const ORDERING_GRID_ROWS = [
  "scheduled_pickup",
  "scheduled_delivery",
  "today_shelf",
  "today_made",
  "recurring",
] as const;
export type OrderingGridRow = (typeof ORDERING_GRID_ROWS)[number];

/**
 * L'état d'une case, du plus ouvert au plus fermé. `code` : fermé par une
 * règle du code, que rien ne règle. `unread` : un réglage n'a pas pu être lu —
 * jamais « fermé » (« le vide qui ment »). `none` : la forme n'existe pas
 * pour cette saisie.
 */
export type OrderingGridState = "open" | "conditional" | "closed" | "code" | "unread" | "none";

/** Le sens d'une raison dans sa case. */
export type OrderingGridEffect = "opens" | "conditions" | "closes";

/** Le réglage qu'une raison nomme : son interrupteur, ou une règle hors réglage. */
export type OrderingGridSetting =
  | "opening"
  | "first_service_day"
  | "delivery"
  | "pickup"
  | "same_day"
  | "counter_stock"
  | "code"
  | "deadline";

/** Pourquoi une case est ce qu'elle est : un code, que l'écran met en mots. */
export type OrderingGridReason =
  | { readonly kind: "opening"; readonly effect: OrderingGridEffect }
  | { readonly kind: "first_service_day"; readonly effect: "conditions"; readonly day: string }
  | { readonly kind: "delivery"; readonly effect: OrderingGridEffect }
  | {
      readonly kind: "pickup_points";
      readonly effect: OrderingGridEffect;
      readonly open: number;
      readonly total: number;
      /** Les points fermés à la clientèle, dans le périmètre regardé. */
      readonly closedLabels: readonly string[];
    }
  | { readonly kind: "same_day"; readonly effect: OrderingGridEffect; readonly door: SameDayDoor }
  | { readonly kind: "same_day_selection"; readonly effect: "conditions" }
  | { readonly kind: "shop_till_pickup_only"; readonly effect: "conditions" }
  | { readonly kind: "no_shelf_for_particular"; readonly effect: "closes" }
  | { readonly kind: "shelf_online"; readonly effect: "conditions" }
  | { readonly kind: "shelf_staff"; readonly effect: "conditions" }
  | {
      readonly kind: "counter_without_stock";
      readonly effect: "conditions";
      readonly open: number;
      readonly total: number;
    }
  | {
      readonly kind: "online_without_stock";
      readonly effect: "conditions";
      readonly open: number;
      readonly total: number;
    }
  | { readonly kind: "until_deadline"; readonly effect: "conditions" }
  | { readonly kind: "recurring_unattended"; readonly effect: "opens" }
  | { readonly kind: "exemption"; readonly effect: "opens" }
  | { readonly kind: "public_payer"; readonly effect: "closes" }
  | { readonly kind: "unread"; readonly effect: "closes"; readonly setting: OrderingGridSetting };

export interface OrderingGridCell {
  readonly state: OrderingGridState;
  readonly reasons: readonly OrderingGridReason[];
}

/** Un point de retrait, tel que la grille le lit. */
export interface OrderingGridPoint {
  readonly id: string;
  readonly label: string;
  readonly pickupAudiences?: DiscountAudiences | undefined;
  /** ⑧ : la saisie de l'équipe vend sans le stock reçu ; `null` : non lu pour ce point. */
  readonly immediateWithoutStock: boolean | null;
  /** ⑧ en ligne : les particuliers commandent pour aujourd'hui sans le stock reçu ; `null` : non lu. */
  readonly publicOnlineWithoutStock?: boolean | null;
}

/**
 * **Un client précis** (« Voir pour un client », § 3.7 du plan) : ce que seul
 * le serveur sait de lui, déjà décidé par les gardes de la passation
 * (`OrderIntake.standingFor`, `OrderGuardReader.isPublicPayer`). La grille ne
 * le rejuge pas : elle le place dans ses cases.
 */
export interface OrderingGridClient {
  /** Une société (et ses saisies pro), ou un particulier. */
  readonly kind: "company" | "particular";
  /**
   * Sa clientèle, telle que la passation la résout (`audienceOf`) : pro pour
   * une société active, suspendue ou en attente ; particulier pour une société
   * close ou ouverte au comptoir.
   */
  readonly audience: CustomerAudience;
  /** La boutique est-elle ouverte à sa clientèle ? */
  readonly ordersOpen: boolean;
  /** Sa passation en ligne serait-elle prise — exemptions comprises ? */
  readonly canOrder: boolean;
  /** Le premier jour qu'il peut commander en ligne ; `null` : aucun, atteint, ou exempté. */
  readonly firstServiceDay: string | null;
  /** Un organisme public : pas de panier récurrent. */
  readonly publicPayer: boolean;
}

/**
 * **Ce que le serveur sait d'un client** — `GET /admin/ordering-grid/companies/:id`
 * ou `/particulars/:id`. `client` entre tel quel dans {@link orderingGridOf} ;
 * le reste est l'encadré « ce qui vaut pour ce client », en lecture.
 */
export interface ClientOrderingFactsView {
  readonly client: OrderingGridClient;
  /** Le statut de la société ; `null` pour un particulier. */
  readonly companyStatus:
    "pending" | "active" | "suspended" | "terminated" | "counter_opened" | null;
  /** Le règlement au compte : accordé, bloqué, jamais accordé ; `null` pour un particulier. */
  readonly accountSettlement: "granted" | "blocked" | "none" | null;
  /** Un de nos restaurants : chaque commande naît offerte, `in_house`. */
  readonly inHouse: boolean;
  /**
   * La carte de son site, pour un sous-compte : la sienne, celle de son
   * principal, ou aucune ; `null` pour un particulier. Elle dit QUOI, pas
   * sous quelle forme : aucune case ne la lit.
   */
  readonly siteMenu: "own" | "common" | "none" | null;
}

/**
 * Les réglages lus. `null` : le réglage n'a pas pu être lu (droit absent,
 * échec) — les cases qui en dépendent disent « non lu ».
 */
export interface OrderingGridInputs {
  readonly opening: Pick<
    OrderOpeningView,
    "ordersOpenToB2b" | "ordersOpenToB2c" | "firstServiceDayB2b" | "firstServiceDayB2c"
  > | null;
  readonly delivery: Pick<
    DeliveryAvailabilityView,
    "openToB2b" | "openToB2c" | "openToB2cStaff"
  > | null;
  readonly sameDay:
    | (SameDayDoorSettings & {
        /** Les particuliers en ligne ne commandent pour aujourd'hui que cette sélection. */
        readonly sameDayPublicSelection?: SameDayPublicSelection | null;
      })
    | null;
  readonly points: readonly OrderingGridPoint[] | null;
  /** Le point regardé ; `null` : tous les points. */
  readonly pointId: string | null;
  /** Aujourd'hui (`AAAA-MM-JJ`), à Paris : un premier jour commandable passé ne restreint plus rien. */
  readonly today: string;
  /** Un client précis : ses colonnes seules, à sa clientèle ; absent : la grille de principe. */
  readonly client?: OrderingGridClient | undefined;
}

export type OrderingGrid = Readonly<
  Record<OrderingGridRow, Readonly<Record<OrderingGridColumn, OrderingGridCell>>>
>;

interface ColumnTraits {
  readonly audience: CustomerAudience;
  /** Le client lui-même, en ligne : l'ouverture ① ② le retient ; l'équipe passe outre. */
  readonly online: boolean;
  readonly door: SameDayDoor;
}

const TRAITS: Readonly<Record<OrderingGridColumn, ColumnTraits>> = {
  particular_online: { audience: "b2c", online: true, door: sameDayDoorOf(null, false) },
  // Une saisie de l'équipe sans société : la porte `counter`, donc ⑥ « pros ».
  particular_staff: { audience: "b2c", online: false, door: sameDayDoorOf(null, true) },
  pro_online: { audience: "b2b", online: true, door: sameDayDoorOf("company", false) },
  pro_commercial: { audience: "b2b", online: false, door: sameDayDoorOf("company", true) },
  pro_counter: { audience: "b2b", online: false, door: sameDayDoorOf("company", true) },
};

const STATE_WEIGHT: Readonly<Record<OrderingGridState, number>> = {
  none: 0,
  open: 1,
  conditional: 2,
  closed: 3,
  code: 4,
  unread: 5,
};

const NONE: OrderingGridCell = { state: "none", reasons: [] };

/** La grille entière : chaque forme, pour chaque saisie. */
export function orderingGridOf(inputs: OrderingGridInputs): OrderingGrid {
  const row = (form: OrderingGridRow): Record<OrderingGridColumn, OrderingGridCell> => ({
    particular_online: cellOf(form, "particular_online", inputs),
    particular_staff: cellOf(form, "particular_staff", inputs),
    pro_online: cellOf(form, "pro_online", inputs),
    pro_commercial: cellOf(form, "pro_commercial", inputs),
    pro_counter: cellOf(form, "pro_counter", inputs),
  });
  return {
    scheduled_pickup: row("scheduled_pickup"),
    scheduled_delivery: row("scheduled_delivery"),
    today_shelf: row("today_shelf"),
    today_made: row("today_made"),
    recurring: row("recurring"),
  };
}

/** Une case : les raisons qui la font, et l'état de la plus fermante. */
export function cellOf(
  form: OrderingGridRow,
  column: OrderingGridColumn,
  inputs: OrderingGridInputs,
): OrderingGridCell {
  if (inputs.client !== undefined && familyOf(column) !== inputs.client.kind) {
    return NONE;
  }
  const reasons = reasonsOf(form, column, inputs);
  return reasons === null ? NONE : { state: stateOf(reasons), reasons };
}

function familyOf(column: OrderingGridColumn): OrderingGridClient["kind"] {
  return column.startsWith("pro_") ? "company" : "particular";
}

/** Les traits d'une colonne ; pour un client, sa clientèle remplace celle de la colonne. */
function traitsOf(column: OrderingGridColumn, inputs: OrderingGridInputs): ColumnTraits {
  const traits = TRAITS[column];
  return inputs.client === undefined ? traits : { ...traits, audience: inputs.client.audience };
}

function reasonsOf(
  form: OrderingGridRow,
  column: OrderingGridColumn,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] | null {
  const traits = traitsOf(column, inputs);
  switch (form) {
    case "scheduled_pickup":
      return [...openingReasons(traits, inputs), pickupReason(traits.audience, inputs)];
    case "scheduled_delivery":
      return column === "particular_staff"
        ? staffParticularDelivery(inputs)
        : [...openingReasons(traits, inputs), deliveryReason(traits, inputs)];
    case "today_shelf":
      return shelfReasons(column, traits, inputs);
    case "today_made":
      return [
        ...openingReasons(traits, inputs),
        ...sameDayReasons(traits.door, inputs),
        { kind: "until_deadline", effect: "conditions" },
      ];
    case "recurring":
      return column === "pro_online" ? recurringReasons(traits, inputs) : null;
  }
}

function shelfReasons(
  column: OrderingGridColumn,
  traits: ColumnTraits,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] {
  const pickup = pickupReason(traits.audience, inputs);
  switch (column) {
    case "particular_staff":
      return [{ kind: "no_shelf_for_particular", effect: "closes" }];
    case "particular_online":
    case "pro_online":
      return [
        ...openingReasons(traits, inputs),
        ...sameDayReasons(traits.door, inputs),
        pickup,
        { kind: "shelf_online", effect: "conditions" },
        ...onlineWithoutStock(traits.door, inputs),
      ];
    case "pro_commercial":
    case "pro_counter":
      // La Commande sur stock du commercial et le Retrait immédiat : toujours
      // ouverts, sur le stock reçu ou ⑧ (décidé par Hugo le 2026-12-13).
      return [pickup, { kind: "shelf_staff", effect: "conditions" }, ...withoutStock(inputs)];
  }
}

/** ① et ② ne retiennent que le client en ligne ; l'équipe passe outre (Hugo, 2026-11-23). */
function openingReasons(
  traits: ColumnTraits,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] {
  if (!traits.online) {
    return [];
  }
  if (inputs.client !== undefined) {
    return clientOpeningReasons(inputs.client, inputs.today);
  }
  if (inputs.opening === null) {
    return [{ kind: "unread", effect: "closes", setting: "opening" }];
  }
  const open = ordersOpenTo(inputs.opening, traits.audience);
  const reasons: OrderingGridReason[] = [{ kind: "opening", effect: open ? "opens" : "closes" }];
  const firstDay =
    traits.audience === "b2b"
      ? inputs.opening.firstServiceDayB2b
      : inputs.opening.firstServiceDayB2c;
  if (open && firstDay !== null && firstDay !== undefined && firstDay > inputs.today) {
    reasons.push({ kind: "first_service_day", effect: "conditions", day: firstDay });
  }
  return reasons;
}

/** Ce que la porte a décidé pour ce client, exemption comprise. */
function clientOpeningReasons(
  client: OrderingGridClient,
  today: string,
): readonly OrderingGridReason[] {
  if (!client.canOrder) {
    return [{ kind: "opening", effect: "closes" }];
  }
  const reasons: OrderingGridReason[] = client.ordersOpen
    ? [{ kind: "opening", effect: "opens" }]
    : [{ kind: "exemption", effect: "opens" }];
  if (client.firstServiceDay !== null && client.firstServiceDay > today) {
    reasons.push({ kind: "first_service_day", effect: "conditions", day: client.firstServiceDay });
  }
  return reasons;
}

function deliveryReason(
  traits: Pick<ColumnTraits, "audience" | "online">,
  inputs: OrderingGridInputs,
): OrderingGridReason {
  if (inputs.delivery === null) {
    return { kind: "unread", effect: "closes", setting: "delivery" };
  }
  return {
    kind: "delivery",
    effect: deliveryOpenTo(inputs.delivery, traits.audience, traits.online ? "customer" : "staff")
      ? "opens"
      : "closes",
  };
}

/**
 * L'équipe livre un particulier selon son propre réglage ④ (Hugo, 2026-12-29),
 * sauf une commande à payer au retrait : personne n'encaisse à la porte.
 */
function staffParticularDelivery(inputs: OrderingGridInputs): readonly OrderingGridReason[] {
  const delivery = deliveryReason({ audience: "b2c", online: false }, inputs);
  return delivery.effect === "closes"
    ? [delivery]
    : [delivery, { kind: "shop_till_pickup_only", effect: "conditions" }];
}

function pickupReason(audience: CustomerAudience, inputs: OrderingGridInputs): OrderingGridReason {
  const points = pointsInScope(inputs);
  if (points === null) {
    return { kind: "unread", effect: "closes", setting: "pickup" };
  }
  const closed = points.filter((point) => !pickupOpenTo(point, audience));
  const open = points.length - closed.length;
  return {
    kind: "pickup_points",
    effect: open === 0 ? "closes" : closed.length === 0 ? "opens" : "conditions",
    open,
    total: points.length,
    closedLabels: closed.map((point) => point.label),
  };
}

function sameDayReasons(
  door: SameDayDoor,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] {
  if (inputs.sameDay === null) {
    return [{ kind: "unread", effect: "closes", setting: "same_day" }];
  }
  const open = sameDayOpenTo(inputs.sameDay, door);
  const limited =
    open && door === "public_online" && (inputs.sameDay.sameDayPublicSelection ?? null) !== null;
  return [
    { kind: "same_day", effect: open ? "opens" : "closes", door },
    ...(limited ? [{ kind: "same_day_selection", effect: "conditions" } as const] : []),
  ];
}

/** ⑧ élargit toute saisie de l'équipe sur la vitrine ; un point non lu ne compte pas comme ouvert. */
function withoutStock(inputs: OrderingGridInputs): readonly OrderingGridReason[] {
  const points = pointsInScope(inputs);
  if (points === null) {
    return [];
  }
  const open = points.filter((point) => point.immediateWithoutStock === true).length;
  return open === 0
    ? []
    : [{ kind: "counter_without_stock", effect: "conditions", open, total: points.length }];
}

/** ⑧ en ligne n'élargit que la commande d'un particulier : un pro reste jugé sur le stock. */
function onlineWithoutStock(
  door: SameDayDoor,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] {
  const points = door === "public_online" ? pointsInScope(inputs) : null;
  const open = (points ?? []).filter((point) => point.publicOnlineWithoutStock === true).length;
  return points === null || open === 0
    ? []
    : [{ kind: "online_without_stock", effect: "conditions", open, total: points.length }];
}

/** Chaque échéance se passe comme si le pro commandait en ligne, sans dérogation. */
function recurringReasons(
  traits: ColumnTraits,
  inputs: OrderingGridInputs,
): readonly OrderingGridReason[] {
  if (inputs.client?.publicPayer === true) {
    return [{ kind: "public_payer", effect: "closes" }];
  }
  // Un panier se livre OU se retire : une voie fermée ne ferme rien tant que
  // l'autre reste praticable ; les deux fermées, les deux se disent.
  const ways = [deliveryReason(traits, inputs), pickupReason(traits.audience, inputs)];
  const reachable = ways.filter((way) => way.effect !== "closes");
  return [
    ...openingReasons(traits, inputs),
    ...(reachable.length > 0 ? reachable : ways),
    { kind: "recurring_unattended", effect: "opens" },
  ];
}

function pointsInScope(inputs: OrderingGridInputs): readonly OrderingGridPoint[] | null {
  if (inputs.points === null) {
    return null;
  }
  return inputs.pointId === null
    ? inputs.points
    : inputs.points.filter((point) => point.id === inputs.pointId);
}

function stateOf(reasons: readonly OrderingGridReason[]): OrderingGridState {
  return reasons
    .map(stateOfReason)
    .reduce<OrderingGridState>(
      (worst, state) => (STATE_WEIGHT[state] > STATE_WEIGHT[worst] ? state : worst),
      "open",
    );
}

const CODE_KINDS: readonly OrderingGridReason["kind"][] = [
  "public_payer",
  "no_shelf_for_particular",
];

function stateOfReason(reason: OrderingGridReason): OrderingGridState {
  if (reason.kind === "unread") {
    return "unread";
  }
  if (CODE_KINDS.includes(reason.kind)) {
    return "code";
  }
  switch (reason.effect) {
    case "opens":
      return "open";
    case "conditions":
      return "conditional";
    case "closes":
      return "closed";
  }
}
