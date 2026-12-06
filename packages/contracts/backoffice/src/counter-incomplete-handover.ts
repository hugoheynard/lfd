import type { OrderSaleUnit } from "@lfd/contracts";
import type { StaffPermission } from "./staff-access.js";

/**
 * **Le droit du geste** `POST /admin/counter/orders/:orderId/incomplete-handover` :
 * celui de la décision d'un départ incomplet, pas celui du comptoir (D7 du
 * plan `documentation/colisage/plan-niveaux-de-suivi-colisage.md`). Le
 * superviseur décide, le comptoir attend.
 *
 * L'aperçu reste sous `handover_counter:read` et ne connaît pas l'appelant :
 * c'est l'écran qui masque le geste quand l'effectif de la personne
 * (`GET /admin/me`) ne porte pas ce droit. Sans lui, le geste répond `403`.
 */
export const COUNTER_INCOMPLETE_HANDOVER_PERMISSION: StaffPermission = "b2b_orders_shortfall:write";

/**
 * **Pourquoi le comptoir ne peut pas proposer un départ incomplet** — un code
 * par cas, dans l'ordre où le geste juge (`POST
 * /admin/counter/orders/:orderId/incomplete-handover`, lot C1). La lecture
 * rend le PREMIER refus que le geste rencontrerait ; l'écran choisit sa
 * phrase (lot C1b, plan
 * `documentation/commandes/reliquat/reliquat.md`, §2.2.1 —
 * Hugo, 2026-11-03).
 *
 * | Code                 | Refus du geste (code d'erreur)                    |
 * | -------------------- | ------------------------------------------------- |
 * | `not_a_pickup`       | `handover.counter.out_of_reach` — une livraison   |
 * | `other_day`          | `handover.counter.out_of_reach` — un autre jour   |
 * | `handover_refused`   | `handover.refused`, `handover.transfer_*` — phrase dans `handoverRefusalReason` |
 * | `already_decided`    | `orders.shortfall_decision.already_decided`       |
 * | `not_confirmed`      | `orders.shortfall_decision.not_confirmed`         |
 * | `card`               | — plus produit (voir plus bas)                     |
 * | `card_unpaid`        | `orders.shortfall_decision.card_unpaid`           |
 * | `card_increase_pending` | `orders.shortfall_decision.card_increase_pending` |
 * | `voucher`            | `orders.shortfall_decision.voucher`               |
 * | `too_old`            | `orders.shortfall_decision.too_old`               |
 * | `not_drawn`          | `packing.order.not_drawn_yet`                     |
 * | `withdrawn`          | `packing.sheet.withdrawn`                         |
 * | `sealed`             | `production.packing.order_sealed`                 |
 * | `counted`            | `packing.containers.counted`                      |
 * | `already_authorized` | `packing.shortfall.already_authorized`            |
 * | `nothing_short`      | `packing.shortfall.nothing_short` — « Remettre » suffit |
 * | `nothing_departs`    | `orders.shortfall_decision.nothing_departs` — renvoyer à l'annulation |
 *
 * 🔴 **`card` n'est plus produit** : une carte encaissée se décide, et le
 * reste se rembourse au solde (plan
 * `documentation/commandes/reliquat/plan-e9-reste-carte.md`, lot E9a). Une
 * carte pas encore encaissée rend `card_unpaid`, une hausse par carte en
 * cours `card_increase_pending`. La valeur reste dans la liste : un contrat
 * servi ne la retire pas sans décision, et un écran ancien la libelle encore.
 */
export const COUNTER_INCOMPLETE_HANDOVER_REFUSALS = [
  "not_a_pickup",
  "other_day",
  "handover_refused",
  "already_decided",
  "not_confirmed",
  "card",
  "card_unpaid",
  "card_increase_pending",
  "voucher",
  "too_old",
  "not_drawn",
  "withdrawn",
  "sealed",
  "counted",
  "already_authorized",
  "nothing_short",
  "nothing_departs",
] as const;

export type CounterIncompleteHandoverRefusal =
  (typeof COUNTER_INCOMPLETE_HANDOVER_REFUSALS)[number];

/**
 * Une ligne du bac : ce qui est dû, ce qui partirait (au bac), ce qui ne
 * partirait pas. `due`, `departing` et `notDeparting` sont des grammes si
 * `saleUnit = "weight"`.
 */
export interface CounterIncompleteHandoverLine {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: OrderSaleUnit;
  readonly due: number;
  readonly departing: number;
  readonly notDeparting: number;
}

/**
 * `GET /admin/counter/orders/:orderId/incomplete-handover`, sous
 * `handover_counter:read` — l'aperçu du départ incomplet, AVANT le geste.
 * Il ne dit pas si l'appelant peut faire le geste : cf.
 * {@link COUNTER_INCOMPLETE_HANDOVER_PERMISSION}.
 *
 * `refusal` vaut `null` quand le départ incomplet peut être proposé. Un
 * aperçu, pas une promesse : le geste rejuge sous verrou.
 *
 * `lines` porte le bac dès que le colisage peut le lire — même quand un refus
 * du commerce passe avant (une carte : on montre ce qui manque, et pourquoi
 * on ne le propose pas) ; vide si la fiche n'est pas lisible (pas tirée,
 * retirée, bac fermé, comptée, départ autorisé, rien ne manque) ou si la
 * commande est hors de portée du comptoir.
 */
export interface CounterIncompleteHandoverView {
  readonly orderId: string;
  readonly refusal: CounterIncompleteHandoverRefusal | null;
  /** La phrase du retrait, pour `handover_refused` seulement ; sinon `null`. */
  readonly handoverRefusalReason: string | null;
  readonly lines: readonly CounterIncompleteHandoverLine[];
  /**
   * Le départ incomplet DÉJÀ tranché — qui l'a validé, et quand — pour
   * `already_decided` et `already_authorized` seulement ; `null` ailleurs, et
   * `null` si aucune décision n'est lisible (Hugo, 2026-11-03 : l'écran offre
   * alors « Remettre la commande » avec « Départ incomplet validé par <Nom> à
   * <heure> »). Le serveur le rend toujours ; optionnel pour que les
   * fixtures du front d'avant restent valides. Dans ces deux cas, `lines` est la décision prise : `departing`
   * ce qui a été décidé de faire partir, `notDeparting` le reste abandonné.
   */
  readonly decision?: CounterIncompleteHandoverDecision | null;
}

/** La décision prise : l'instant (ISO) et l'auteur nommé par l'annuaire, `null` s'il n'y est plus. */
export interface CounterIncompleteHandoverDecision {
  readonly decidedAt: string;
  readonly decidedByName: string | null;
}
