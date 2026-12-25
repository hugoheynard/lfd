import type { OrderClientele } from "@lfd/contracts";

import {
  GiftMaximumBelowEngagedError,
  GiftOfferAlreadyPausedError,
  GiftOfferArchivedError,
  GiftOfferEngagedError,
  GiftOfferNotPausedError,
  GiftOrderLimitBelowEngagedError,
  InvalidGiftReferenceError,
} from "../errors/gift-offer-errors.js";
import { giftAudience, reaches, type GiftAudience } from "../value-objects/gift-audience.js";
import {
  eligiblePiecesIn,
  giftLimit,
  giftRule,
  giftsFor,
  type CountedLine,
  type GiftRule,
} from "../value-objects/gift-quantity.js";
import { giftWindow } from "../value-objects/gift-window.js";

/** Ce que l'équipe décide d'une offre — à la création comme à la modification. */
export interface GiftOfferTermsInput {
  readonly itemSku: string;
  readonly rule: string;
  /** Le seuil, en commandes. */
  readonly orderLimit: number;
  /** Le maximum de pièces offertes ; `null` = aucun. */
  readonly maxGifts: number | null;
  readonly audience: string;
  readonly operationKey: string;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

/** Les mêmes, jugés. */
export type GiftOfferTerms = Omit<GiftOfferTermsInput, "rule" | "audience"> & {
  readonly rule: GiftRule;
  readonly audience: GiftAudience;
};

interface GiftOfferLife {
  readonly pausedAt: Date | null;
  readonly archivedAt: Date | null;
}

interface GiftOfferBirth {
  readonly id: string;
  readonly createdBy: string;
  readonly createdAt: Date;
}

export type GiftOfferSnapshot = GiftOfferBirth & GiftOfferTerms & GiftOfferLife;
export type GiftOfferRecord = GiftOfferBirth & GiftOfferTermsInput & GiftOfferLife;

/** Ce qu'une offre a déjà donné, commandes annulées exclues. */
export interface GiftEngagement {
  readonly orders: number;
  readonly gifts: number;
}

export const NOTHING_ENGAGED: GiftEngagement = { orders: 0, gifts: 0 };

/**
 * **Une offre cadeau** : quel article, combien par commande, pour combien de
 * commandes, à qui, sur quelle opération, quand
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C2 à C4 bis).
 *
 * L'invariant : jamais plus de commandes servies que le seuil, jamais plus de
 * pièces que le maximum — et aucun des deux ne descend sous ce qui est engagé.
 * L'engagement vient de l'appelant, compté SOUS le verrou de la ligne de
 * l'offre : l'agrégat juge, la base compte.
 *
 * Jamais supprimée : on l'archive, et elle ne rouvre pas.
 */
export class GiftOffer {
  private constructor(
    private readonly birth: GiftOfferBirth,
    private terms: GiftOfferTerms,
    private life: GiftOfferLife,
  ) {}

  static create(birth: GiftOfferBirth, terms: GiftOfferTermsInput): GiftOffer {
    return new GiftOffer(birth, termsOf(terms), { pausedAt: null, archivedAt: null });
  }

  static reconstitute(record: GiftOfferRecord): GiftOffer {
    const { id, createdBy, createdAt, pausedAt, archivedAt, ...terms } = record;
    return new GiftOffer({ id, createdBy, createdAt }, termsOf(terms), { pausedAt, archivedAt });
  }

  get id(): string {
    return this.birth.id;
  }

  get itemSku(): string {
    return this.terms.itemSku;
  }

  get operationKey(): string {
    return this.terms.operationKey;
  }

  /** L'offre sert-elle cette clientèle à cet instant ? Ne dit pas s'il en reste. */
  isOpenTo(clientele: OrderClientele, at: Date): boolean {
    return this.isRunning(at) && reaches(this.terms.audience, clientele);
  }

  /** Les clientèles que l'offre atteint. */
  clienteles(): readonly OrderClientele[] {
    return (["pro", "public"] as const).filter((one) => reaches(this.terms.audience, one));
  }

  /**
   * **Ce que ce panier recevrait** : la règle, ramenée à ce qui reste du maximum.
   * `0` quand il n'a aucun article éligible, ou que l'offre est épuisée.
   *
   * Un panier qui porte déjà l'article offert ne reçoit rien : une commande n'a
   * qu'une ligne par article.
   */
  quantityFor(
    lines: readonly CountedLine[],
    eligible: readonly string[],
    engaged: GiftEngagement,
  ): number {
    if (engaged.orders >= this.terms.orderLimit || lines.some((l) => l.sku === this.itemSku)) {
      return 0;
    }
    const wanted = giftsFor(this.terms.rule, eligiblePiecesIn(lines, eligible));
    return Math.min(wanted, this.remainingGifts(engaged) ?? wanted);
  }

  /** L'offre peut-elle encore donner `quantity` pièces à UNE commande de plus ? */
  covers(quantity: number, engaged: GiftEngagement, at: Date): boolean {
    return (
      this.isRunning(at) && engaged.orders < this.terms.orderLimit && this.fits(quantity, engaged)
    );
  }

  /**
   * **Ce qu'une commande modifiée garde** (C8). Le nombre d'articles éligibles
   * inchangé, le cadeau l'est aussi : une sélection recomposée depuis par
   * l'équipe n'est pas un geste du client. Une hausse prend ce qui reste du
   * maximum ; le seuil ne la regarde pas, sa place est prise.
   *
   * Ni les dates, ni la pause, ni l'archivage n'y changent rien : la promesse est faite.
   */
  revisedQuantity(
    revision: {
      readonly current: number;
      readonly before: readonly CountedLine[];
      readonly after: readonly CountedLine[];
    },
    eligible: readonly string[],
    engaged: GiftEngagement,
  ): number {
    const before = eligiblePiecesIn(revision.before, eligible);
    const after = eligiblePiecesIn(revision.after, eligible);
    if (before === after) {
      return revision.current;
    }
    const wanted = giftsFor(this.terms.rule, after);
    const left = this.remainingGifts(engaged);
    return left === null ? wanted : Math.min(wanted, revision.current + left);
  }

  /** Le maximum couvre-t-il `added` pièces de plus ? Toujours vrai sans maximum. */
  fits(added: number, engaged: GiftEngagement): boolean {
    const left = this.remainingGifts(engaged);
    return left === null || added <= left;
  }

  /** Les pièces encore à donner ; `null` sans maximum. */
  remainingGifts(engaged: GiftEngagement): number | null {
    return this.terms.maxGifts === null ? null : Math.max(0, this.terms.maxGifts - engaged.gifts);
  }

  /** Les commandes encore à servir. */
  remainingOrders(engaged: GiftEngagement): number {
    return Math.max(0, this.terms.orderLimit - engaged.orders);
  }

  /** Plus rien à donner : le seuil est atteint, ou le maximum. */
  isExhausted(engaged: GiftEngagement): boolean {
    return this.remainingOrders(engaged) === 0 || this.remainingGifts(engaged) === 0;
  }

  /**
   * Réécrit l'offre.
   *
   * @throws {GiftOfferArchivedError}
   * @throws {GiftOfferEngagedError} l'article ou la règle change alors que des commandes l'ont.
   * @throws {GiftOrderLimitBelowEngagedError} @throws {GiftMaximumBelowEngagedError}
   */
  revise(terms: GiftOfferTermsInput, engaged: GiftEngagement): void {
    this.ensureNotArchived();
    const next = termsOf(terms);
    const samePromise = next.itemSku === this.terms.itemSku && next.rule === this.terms.rule;
    if (engaged.orders > 0 && !samePromise) {
      throw new GiftOfferEngagedError(engaged.orders);
    }
    if (next.orderLimit < engaged.orders) {
      throw new GiftOrderLimitBelowEngagedError(next.orderLimit, engaged.orders);
    }
    if (next.maxGifts !== null && next.maxGifts < engaged.gifts) {
      throw new GiftMaximumBelowEngagedError(next.maxGifts, engaged.gifts);
    }
    this.terms = next;
  }

  /** @throws {GiftOfferArchivedError} @throws {GiftOfferAlreadyPausedError} */
  pause(at: Date): void {
    this.ensureNotArchived();
    if (this.life.pausedAt !== null) {
      throw new GiftOfferAlreadyPausedError();
    }
    this.life = { ...this.life, pausedAt: at };
  }

  /** @throws {GiftOfferArchivedError} @throws {GiftOfferNotPausedError} */
  resume(): void {
    this.ensureNotArchived();
    if (this.life.pausedAt === null) {
      throw new GiftOfferNotPausedError();
    }
    this.life = { ...this.life, pausedAt: null };
  }

  /** Définitif : les commandes servies gardent leur cadeau. @throws {GiftOfferArchivedError} */
  archive(at: Date): void {
    this.ensureNotArchived();
    this.life = { ...this.life, archivedAt: at };
  }

  snapshot(): GiftOfferSnapshot {
    return { ...this.birth, ...this.terms, ...this.life };
  }

  private isRunning(at: Date): boolean {
    const { startsAt, endsAt } = this.terms;
    return (
      this.life.pausedAt === null &&
      this.life.archivedAt === null &&
      startsAt.getTime() <= at.getTime() &&
      (endsAt === null || at.getTime() < endsAt.getTime())
    );
  }

  private ensureNotArchived(): void {
    if (this.life.archivedAt !== null) {
      throw new GiftOfferArchivedError();
    }
  }
}

function termsOf(raw: GiftOfferTermsInput): GiftOfferTerms {
  return {
    itemSku: reference("l'article offert", raw.itemSku),
    rule: giftRule(raw.rule),
    orderLimit: giftLimit("commandes", raw.orderLimit),
    maxGifts: raw.maxGifts === null ? null : giftLimit("cadeaux", raw.maxGifts),
    audience: giftAudience(raw.audience),
    operationKey: reference("l'opération", raw.operationKey),
    ...giftWindow(raw.startsAt, raw.endsAt),
  };
}

/** @throws {InvalidGiftReferenceError} vide. */
function reference(subject: string, raw: string): string {
  const value = raw.trim();
  if (value === "") {
    throw new InvalidGiftReferenceError(subject);
  }
  return value;
}
