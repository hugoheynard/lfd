import { columnsOfDiscount, promoDiscountOf, type PromoDiscount } from "./promo-discount.js";
import { promoCodeText } from "./promo-code-text.js";
import { assertNeverFree, type PromoTarget } from "./promo-targets.js";
import {
  InvalidPromoCodeError,
  PromoCodeArchivedError,
  PromoCodeMaxBelowUsedError,
  PromoCodeNotValidError,
} from "./promo-errors.js";

/** Ce que l'équipe règle d'un code : tout sauf ses lettres, qui ne changent plus. */
export interface PromoTermsInput {
  readonly percentOff: number | null;
  readonly amountOffCents: number | null;
  readonly ticketTypeIds: readonly string[];
  /** `null` : sans maximum. */
  readonly maxUses: number | null;
  readonly validFrom: Date | null;
  readonly validUntil: Date | null;
}

export interface PromoCodeSnapshot {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  /** En majuscules ({@link promoCodeText}). */
  readonly code: string;
  readonly discount: PromoDiscount;
  readonly ticketTypeIds: readonly string[];
  readonly maxUses: number | null;
  /** Utilisations en cours ou converties ; tenu par la base, jamais écrit par l'agrégat. */
  readonly used: number;
  /** Utilisations reprises au-delà du maximum par un paiement tardif. */
  readonly overused: number;
  readonly validFrom: Date | null;
  readonly validUntil: Date | null;
  readonly createdAt: Date;
  readonly createdBy: string;
  readonly archivedAt: Date | null;
  readonly archivedBy: string | null;
}

export interface DeclarePromoCodeInput {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly code: string;
  readonly terms: PromoTermsInput;
  /** Les tarifs de l'événement, au moment de déclarer : un code ne vise qu'eux. */
  readonly eventTicketTypes: readonly PromoTarget[];
  readonly staffUserId: string;
  readonly at: Date;
}

/** Ce qu'une sélection recopie d'un code quand elle le pose. */
export interface PromoUseTerms {
  readonly promoCodeId: string;
  readonly code: string;
  readonly discount: PromoDiscount;
  readonly ticketTypeIds: readonly string[];
}

const MAX_TARGETS = 30;
const MAX_USES = 1_000_000;

/**
 * **Un code promo d'un événement** (`plan-e4.md`, § 5.6) : des lettres
 * insensibles à la casse, une remise en centimes ou en pourcentage entier, les
 * tarifs visés, un nombre d'utilisations au plus, une fenêtre de validité.
 *
 * Ses utilisations se prennent comme des places, dans la base
 * (`promo_code.used`), sous la transaction de la sélection qui le pose :
 * l'agrégat ne compte pas, il juge ce que l'équipe écrit. Un code ne
 * s'efface pas : il s'archive, et une sélection qui le porte déjà le garde.
 */
export class PromoCode {
  private constructor(private state: PromoCodeSnapshot) {}

  /**
   * @throws {InvalidPromoCodeError} des lettres, une remise, des tarifs ou une fenêtre invalides.
   * @throws {PromoCodeMakesFreeError} la remise rendrait gratuit un tarif payant visé.
   */
  static declare(input: DeclarePromoCodeInput): PromoCode {
    const terms = checkedTerms(input.terms, input.eventTicketTypes, 0);
    return new PromoCode({
      id: input.id,
      legalEntityId: input.legalEntityId,
      eventId: input.eventId,
      code: promoCodeText(input.code),
      ...terms,
      used: 0,
      overused: 0,
      createdAt: input.at,
      createdBy: input.staffUserId,
      archivedAt: null,
      archivedBy: null,
    });
  }

  static restore(snapshot: PromoCodeSnapshot): PromoCode {
    return new PromoCode(snapshot);
  }

  /**
   * Change la remise, les tarifs, le maximum ou la fenêtre. Une sélection qui
   * porte déjà le code garde ce qu'elle en a recopié.
   *
   * @returns `false` : rien ne change.
   * @throws {PromoCodeArchivedError} le code est archivé.
   * @throws {PromoCodeMaxBelowUsedError} le maximum passerait sous les utilisations prises.
   * @throws {InvalidPromoCodeError} une remise, des tarifs ou une fenêtre invalides.
   * @throws {PromoCodeMakesFreeError} la remise rendrait gratuit un tarif payant visé.
   */
  revise(input: PromoTermsInput, eventTicketTypes: readonly PromoTarget[]): boolean {
    if (this.state.archivedAt !== null) {
      throw new PromoCodeArchivedError();
    }
    const terms = checkedTerms(input, eventTicketTypes, this.state.used);
    if (sameTerms(this.state, terms)) {
      return false;
    }
    this.state = { ...this.state, ...terms };
    return true;
  }

  /** @returns `false` : déjà archivé, rien ne change. */
  archive(staffUserId: string, at: Date): boolean {
    if (this.state.archivedAt !== null) {
      return false;
    }
    this.state = { ...this.state, archivedAt: at, archivedBy: staffUserId };
    return true;
  }

  /**
   * Ce qu'une sélection recopie en posant le code, à l'instant `at`. Le compte
   * des utilisations se juge ensuite en base, sous verrou.
   *
   * @throws {PromoCodeNotValidError} archivé, ou hors de sa fenêtre.
   */
  termsForUseAt(at: Date): PromoUseTerms {
    const { archivedAt, validFrom, validUntil } = this.state;
    const time = at.getTime();
    if (
      archivedAt !== null ||
      (validFrom !== null && time < validFrom.getTime()) ||
      (validUntil !== null && time >= validUntil.getTime())
    ) {
      throw new PromoCodeNotValidError();
    }
    const { id, code, discount, ticketTypeIds } = this.state;
    return { promoCodeId: id, code, discount, ticketTypeIds };
  }

  snapshot(): PromoCodeSnapshot {
    return this.state;
  }
}

type CheckedTerms = Pick<
  PromoCodeSnapshot,
  "discount" | "ticketTypeIds" | "maxUses" | "validFrom" | "validUntil"
>;

function checkedTerms(
  input: PromoTermsInput,
  eventTicketTypes: readonly PromoTarget[],
  used: number,
): CheckedTerms {
  const discount = promoDiscountOf(input.percentOff, input.amountOffCents);
  const ticketTypeIds = [...new Set(input.ticketTypeIds)].sort();
  if (ticketTypeIds.length === 0 || ticketTypeIds.length > MAX_TARGETS) {
    throw new InvalidPromoCodeError(
      `Un code vise de 1 à ${String(MAX_TARGETS)} tarifs de l'événement : cochez ceux qu'il ouvre.`,
    );
  }
  const targets = eventTicketTypes.filter(({ id }) => ticketTypeIds.includes(id));
  if (targets.length !== ticketTypeIds.length) {
    throw new InvalidPromoCodeError(
      "Un des tarifs visés n'est pas de cet événement, ou n'y est plus : rechargez la page.",
    );
  }
  assertNeverFree(discount, targets);
  const { maxUses, validFrom, validUntil } = input;
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > MAX_USES)) {
    throw new InvalidPromoCodeError(
      "Le nombre d'utilisations au plus est un nombre entier d'au moins 1 ; laissez-le vide pour ne pas limiter.",
    );
  }
  if (maxUses !== null && maxUses < used) {
    throw new PromoCodeMaxBelowUsedError(used);
  }
  if (validFrom !== null && validUntil !== null && validFrom.getTime() >= validUntil.getTime()) {
    throw new InvalidPromoCodeError("La fin de validité du code vient après son début.");
  }
  return { discount, ticketTypeIds, maxUses, validFrom, validUntil };
}

function sameTerms(current: PromoCodeSnapshot, next: CheckedTerms): boolean {
  const a = columnsOfDiscount(current.discount);
  const b = columnsOfDiscount(next.discount);
  return (
    a.percentOff === b.percentOff &&
    a.amountOffCents === b.amountOffCents &&
    current.ticketTypeIds.join(",") === next.ticketTypeIds.join(",") &&
    current.maxUses === next.maxUses &&
    current.validFrom?.getTime() === next.validFrom?.getTime() &&
    current.validUntil?.getTime() === next.validUntil?.getTime()
  );
}
