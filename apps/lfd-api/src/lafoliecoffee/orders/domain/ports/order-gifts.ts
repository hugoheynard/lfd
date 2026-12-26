import type { OrderClientele } from "@lfd/contracts";

import type { OrderGiftLine } from "../value-objects/gift-line.js";

/** Une ligne demandée, telle qu'une offre la compte. */
export interface GiftedBasketLine {
  readonly sku: string;
  readonly quantity: number;
  /** Absent = à la pièce. */
  readonly saleUnit?: "piece" | "weight" | undefined;
}

/** Le panier qu'une offre juge : ce que le client a demandé, rien d'autre. */
export interface GiftedBasket {
  readonly lines: readonly GiftedBasketLine[];
  readonly clientele: OrderClientele;
  /** La société qui commande ; `null` : un particulier. */
  readonly companyId: string | null;
  readonly at: Date;
}

/** Ce que l'écran a annoncé au client avant qu'il valide. */
export interface ExpectedGift {
  readonly offerId: string;
  /** Absente : l'écran n'a pas dit combien. */
  readonly quantity?: number | undefined;
}

/**
 * **Le cadeau d'une commande en ligne**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C5, C6).
 *
 * Déclaré par la commande, implémenté par `order-gifts/`, relié par un module
 * `@Global` d'`appBootstrap/` — comme `LoyaltyVoucherRedemption`. Le seul montant qui
 * en sort est ce que le cadeau aurait coûté : dit sur les papiers, compté nulle part.
 */
export abstract class OrderGifts {
  /**
   * La ligne que la plus ancienne offre ouverte ajouterait à ce panier, ou
   * `null`. N'engage rien : {@link hold} tranche à l'écriture.
   *
   * @throws {OrderGiftExhaustedError} `expected` est donné, et ce n'est plus ce
   *   que la commande recevrait.
   */
  abstract propose(
    basket: GiftedBasket,
    expected: ExpectedGift | null,
  ): Promise<OrderGiftLine | null>;

  /**
   * **Engage** la ligne composée : verrouille l'offre, recompte, et refuse si la
   * place ou la quantité ne tient plus.
   *
   * 🔴 À appeler DANS la transaction qui écrit la commande, AVANT de l'écrire,
   * après le verrou de la journée et avant celui du bon de fidélité. Le compte
   * étant celui des lignes, c'est le verrou tenu jusqu'au `COMMIT` qui le rend vrai.
   *
   * @throws {OrderGiftExhaustedError}
   */
  abstract hold(gift: OrderGiftLine, at: Date): Promise<void>;
}

/** La ligne offerte d'une commande qu'on modifie, et ses lignes avant et après. */
export interface GiftRevision {
  readonly current: OrderGiftLine;
  /** Avec leur produit figé, qui reste lisible une fois l'article retiré. */
  readonly before: readonly (GiftedBasketLine & { readonly productId?: string | null })[];
  readonly after: readonly GiftedBasketLine[];
}

/**
 * **La ligne offerte suit une modification** (C8) — un port à part : la révision
 * ne propose jamais de cadeau, elle ne fait que recalculer le sien.
 */
export abstract class OrderGiftRevising {
  /** La ligne recalculée, ou `null` quand le dernier article éligible est parti. */
  abstract revised(revision: GiftRevision): Promise<OrderGiftLine | null>;

  /**
   * Engage les pièces AJOUTÉES par une modification, sous le verrou de l'offre.
   * À appeler dans la transaction de la révision, avant d'écrire ses lignes.
   *
   * @throws {OrderGiftExhaustedError} le maximum de cadeaux ne les couvre plus.
   */
  abstract holdAdded(offerId: string, added: number): Promise<void>;
}

/**
 * Aucun cadeau : le défaut des gestes construits sans le port (les doubles des
 * suites) ; Nest injecte toujours les adaptateurs.
 */
export const NO_ORDER_GIFTS: OrderGifts & OrderGiftRevising = {
  propose: () => Promise.resolve(null),
  hold: () => Promise.resolve(),
  revised: ({ current }) => Promise.resolve(current),
  holdAdded: () => Promise.resolve(),
};
