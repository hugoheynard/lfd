/**
 * **D'où vient la marchandise d'une commande** (plan
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`).
 *
 * - `planned` : fabriquée pour elle — elle entre au plan du fournil, au
 *   transfert, aux échéances du four. Toute commande d'avant la marque.
 * - `shelf` : prise dans le stock du jour d'une vitrine — pour aujourd'hui,
 *   qu'aucun lecteur de production ni de transport ne voit (`notFromStock`,
 *   `plan-filter.ts`). Un retrait la prend à son point ; une livraison, que
 *   seule l'équipe saisit, à la vitrine du point de départ des tournées.
 *
 * - `after_the_fact` : un complément constaté après coup — un article livré en
 *   plus, jamais saisi, facturé par une petite commande rattachée à son
 *   origine (`le-pointage-et-les-rattrapages.md`). Elle naît remise,
 *   le jour de son origine : ni fournil, ni colisage, ni tournée, ni comptoir.
 *   Seule la fabrique `Order.supplement` la pose.
 *
 * Ce n'est ni un mode d'acheminement (retrait ou livraison se lisent sur
 * `fulfillment.method`, et la file du comptoir, la remise, le BL et la
 * facture suivent ce mode) ni `placedOffPlan`, qui n'est qu'un badge. Figée
 * à la passation : l'agrégat n'a aucun setter.
 */
export const ORDER_SUPPLIES = ["planned", "shelf", "after_the_fact"] as const;

export type OrderSupply = (typeof ORDER_SUPPLIES)[number];

/**
 * **Le raccourci de saisie** qui a posé la commande — `immediate_pickup` est le
 * « Retrait immédiat » du comptoir (§1, §5). Une trace pour compter, croisée
 * avec la clientèle figée ; il ne décide de rien.
 */
export const ORDER_ENTRY_SHORTCUTS = ["immediate_pickup"] as const;

export type OrderEntryShortcut = (typeof ORDER_ENTRY_SHORTCUTS)[number];

/**
 * **D'où vient la saisie de l'équipe** (Hugo, 2026-11-03, E4 étendu) :
 * `counter` est le comptoir, qu'il prenne sur la vitrine ou programme ;
 * `commercial`, la saisie du commercial. Elle décide du règlement admis et,
 * depuis le 2026-11-04 (Hugo), la commande la garde : le back-office dit
 * « Prise au comptoir » ou « Prise par le commercial ». Figée à la passation
 * par l'agrégat, `null` pour une commande du client lui-même.
 */
export const ORDER_ENTRY_ORIGINS = ["commercial", "counter"] as const;

export type OrderEntryOrigin = (typeof ORDER_ENTRY_ORIGINS)[number];

/** La saisie au comptoir — la seule origine d'une commande réglée à la caisse de la boutique. */
export const COUNTER_ENTRY: OrderEntryOrigin = "counter";

/** La saisie du commercial — la seule origine qui livre depuis la vitrine. */
export const COMMERCIAL_ENTRY: OrderEntryOrigin = "commercial";

/**
 * **La marque décidée par l'appelant**, telle que `Order.draft` la reçoit.
 *
 * Une commande `shelf` porte « aujourd'hui » (`AAAA-MM-JJ`) tel que
 * l'appelant l'a lu à son horloge : l'agrégat compare, il ne lit jamais
 * l'heure (comme `Company.activate`). Le raccourci n'existe que sur une
 * `shelf` — un « Retrait immédiat » est toujours pris en vitrine (§5) ; la
 * forme le rend inexprimable ailleurs, et le CHECK
 * `orders_entry_shortcut_on_shelf` le tient en base.
 */
export type OrderSupplyDecision =
  | { readonly supply: "planned" }
  | {
      readonly supply: "shelf";
      readonly today: string;
      readonly entryShortcut: OrderEntryShortcut | null;
      /**
       * La porte de la livraison sur stock — absente, une livraison est
       * refusée. Seule la saisie de l'équipe la pose (`staffSupplyOf`) : une
       * commande du client ne peut pas devenir une livraison sur stock.
       */
      readonly delivery?: ShelfDeliverySource;
    };

/**
 * **D'où part une livraison sur stock** : la vitrine du point de départ des
 * tournées, lue par le serveur à la passation — `null` quand aucun point ne
 * fait départ. Le commercial ne la choisit pas : c'est de là que part le
 * camion.
 */
export interface ShelfDeliverySource {
  readonly departureSiteId: string | null;
}

/**
 * La marque telle que la commande la porte et la rend — sans « aujourd'hui ».
 * Elle porte aussi d'où vient la saisie : comme le raccourci, une trace de
 * l'entrée, figée à la passation et reportée par une révision.
 */
export interface OrderSupplyMark {
  readonly supply: OrderSupply;
  readonly entryShortcut: OrderEntryShortcut | null;
  readonly entryOrigin: OrderEntryOrigin | null;
  /**
   * La vitrine dont une commande `shelf` tire sa marchandise, quel que soit
   * son mode — `null` hors `shelf`. C'est le point où le stock compte sa part.
   */
  readonly shelfSiteId: string | null;
}

/** Le comportement d'avant la marque : fabriquée pour elle. */
export const PLANNED_SUPPLY: OrderSupplyDecision = { supply: "planned" };

/**
 * **La marque d'un complément constaté après coup** — hors de
 * {@link OrderSupplyDecision}, le type d'entrée de `Order.draft` : aucun
 * appelant de la passation ne peut la demander. Seule `Order.supplement` la
 * pose (`le-pointage-et-les-rattrapages.md`).
 */
export interface AfterTheFactSupply {
  readonly supply: "after_the_fact";
}

export const AFTER_THE_FACT_SUPPLY: AfterTheFactSupply = { supply: "after_the_fact" };

/** Ce que l'agrégat juge et marque : une décision de la passation, ou le complément. */
export type ComposedSupply = OrderSupplyDecision | AfterTheFactSupply;

/**
 * La marque d'une décision, sans le jour qui n'a servi qu'à la juger.
 *
 * @param shelfSiteId la vitrine source, gardée sur une `shelf` seulement :
 *   une commande fabriquée ne prend rien à aucune vitrine.
 */
export function supplyMarkOf(
  decision: ComposedSupply,
  entryOrigin: OrderEntryOrigin | null,
  shelfSiteId: string | null = null,
): OrderSupplyMark {
  switch (decision.supply) {
    case "shelf":
      return { supply: "shelf", entryShortcut: decision.entryShortcut, entryOrigin, shelfSiteId };
    case "planned":
      return { supply: "planned", entryShortcut: null, entryOrigin, shelfSiteId: null };
    case "after_the_fact":
      return { supply: "after_the_fact", entryShortcut: null, entryOrigin, shelfSiteId: null };
  }
}

/**
 * **Prise sur la vitrine du jour ?** — vrai pour `shelf` seulement. Un
 * complément après coup n'a rien pris à la vitrine : il est déjà parti avec
 * son origine.
 */
export function takenFromShelf(supply: OrderSupply): boolean {
  switch (supply) {
    case "shelf":
      return true;
    case "planned":
    case "after_the_fact":
      return false;
  }
}

/**
 * **Passe-t-elle par l'atelier du fournil ?** — vrai pour `planned`
 * seulement : une commande sur stock est déjà cuite, un complément après
 * coup est déjà parti. Ce que l'inscription au fournil (annulation, retrait
 * de l'atelier, révision) lit pour savoir s'il y a un atelier à prévenir.
 */
export function goesThroughWorkshop(supply: OrderSupply): boolean {
  switch (supply) {
    case "planned":
      return true;
    case "shelf":
    case "after_the_fact":
      return false;
  }
}
