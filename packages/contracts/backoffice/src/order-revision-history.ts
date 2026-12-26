import type { BillingAddressPayload, FulfillmentWindow } from "@lfd/contracts";
import type { FulfillmentMethod, OrderSaleUnit } from "@lfd/contracts";
import type { OrderClientele } from "@lfd/contracts";
import type { OrderRevisionChange } from "@lfd/contracts";

/**
 * **Les versions précédentes d'une commande** — `GET /admin/orders/:id/revisions`
 * (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
 *
 * Une entrée par modification, la plus récente en tête : qui, quand, ce qui a
 * changé, l'écart, et la composition REMPLACÉE telle qu'elle était écrite.
 * Réservé à l'équipe : le client ne voit que la commande actuelle (partie 1).
 */
export interface OrderRevisionEntryView {
  /** La révision remplacée : `0` est la composition de la passation. */
  readonly replacedRevision: number;
  /** Instant ISO de la modification. */
  readonly revisedAt: string;
  readonly author: OrderRevisionAuthorView;
  readonly changes: readonly OrderRevisionChange[];
  readonly totalBeforeCents: number;
  /** Le TTC avant et après. */
  readonly totalAfterCents: number;
  /**
   * Le HT avant et après (`orderPretaxCents`), que l'écran dit pour une
   * commande pro ; `null` sur une révision gardée avant le 2026-11-21.
   */
  readonly pretaxBeforeCents: number | null;
  readonly pretaxAfterCents: number | null;
  /** Qui commande ; `null` sur une commande d'avant la colonne — l'écran dit le TTC. */
  readonly clientele: OrderClientele | null;
  /**
   * La composition remplacée ; `null` quand son JSON ne se relit pas (forme
   * inattendue) — l'écran le dit plutôt que d'inventer.
   */
  readonly replaced: ReplacedCompositionView | null;
}

/**
 * Qui a modifié. `name` : le nom de la personne (client ou fiche staff), `null`
 * quand elle n'est plus connue — jamais un nom inventé.
 */
export interface OrderRevisionAuthorView {
  readonly kind: "customer" | "staff";
  readonly name: string | null;
}

/** Une ligne de la composition remplacée, au prix qu'elle avait. */
export interface ReplacedLineView {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes si `saleUnit = weight`. */
  readonly quantity: number;
  /**
   * L'unité de la quantité. Une composition archivée avant la vente au poids
   * ne la porte pas, et se relit `piece` — ce qu'étaient toutes ses lignes.
   */
  readonly saleUnit: OrderSaleUnit;
  /** Prix unitaire HT, en millicentimes — au kilo pour une ligne au poids. */
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** Total HT de la ligne, en centimes. */
  readonly lineTotalCents: number;
  /**
   * Le cadeau d'une offre, à 0 €. Un article payé et offert a deux lignes. Absent : le
   * client l'avait commandée.
   */
  readonly gift?: true;
}

/** La commande telle qu'elle était avant la modification : lignes, montants, acheminement. */
export interface ReplacedCompositionView {
  /** `AAAA-MM-JJ`, ou `null`. */
  readonly requestedDeliveryDate: string | null;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly pickupAddress: BillingAddressPayload | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /** Le créneau convenu, ou `null`. */
  readonly window: FulfillmentWindow | null;
  readonly note: string;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly deliveryFeeCents: number;
  readonly vatCents: number;
  readonly totalCents: number;
  readonly lines: readonly ReplacedLineView[];
}
