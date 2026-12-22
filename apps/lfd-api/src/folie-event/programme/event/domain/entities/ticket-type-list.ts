import { buildLocalized } from "../../../../../platform/i18n/localized-text.js";
import {
  FOLIE_EVENT_LANGUAGES,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { InvalidTicketTypeError, UnknownEventLineError } from "../errors/event-errors.js";
import { instantOf, readable, type ParisMoment } from "../value-objects/paris-moment.js";
import { VatRate } from "../value-objects/vat-rate.js";
import { assertStepsWithin, sayCents, type PriceStep } from "./price-ladder.js";

/** Un tarif tel que l'équipe le saisit. L'ordre de la liste est celui de la page. */
export interface TicketTypeInput {
  /** Absent : un tarif neuf. */
  readonly id?: string | undefined;
  readonly name: LocalizedInput;
  /** Toutes taxes comprises ; zéro pour un billet gratuit. */
  readonly priceCents: number;
  /** `null` : seules les places des séances limitent la vente. */
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: ParisMoment | null;
  readonly salesCloseAt: ParisMoment | null;
  /**
   * Le taux de TVA du tarif quand il s'écarte de celui de l'événement, en
   * pourcentage (`5.5`) ; `null` : celui de l'événement. Absent de l'envoi :
   * le tarif garde le sien (un écran qui ne le connaît pas ne l'efface pas).
   */
  readonly vatRatePercent?: number | null | undefined;
  /** Le prix plancher, que ni une marche ni un code ne franchit ; absent : gardé. */
  readonly floorCents?: number | null | undefined;
  /** Le prix plafond ; absent : gardé. */
  readonly ceilingCents?: number | null | undefined;
  /** Un tarif caché ne s'affiche pas ; un code promo l'ouvre. Absent : gardé. */
  readonly hidden?: boolean | undefined;
}

export interface TicketType {
  readonly id: string;
  readonly name: LocalizedText;
  readonly priceCents: number;
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: Date | null;
  readonly salesCloseAt: Date | null;
  /** L'exception du tarif ; `null` : le taux de l'événement (`resolveVatRate`). */
  readonly vatRate: VatRate | null;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  readonly hidden: boolean;
  /** L'échelle de prix, dans son ordre de lecture (`priceAt`). Elle se règle à part. */
  readonly steps: readonly PriceStep[];
  /**
   * Le tarif modèle du rendez-vous dont il est la copie : le rendez-vous le
   * retrouve par là. `null` ou absent : un événement isolé, ou un tarif ajouté
   * à la date.
   */
  readonly templateId?: string | null | undefined;
}

const MAX_TICKET_TYPES = 30;
const MAX_PRICE_CENTS = 10_000_000;
const MAX_QUOTA = 1_000_000;
const MAX_PER_ORDER = 100;

/** @throws {UnknownEventLineError} un identifiant que l'événement n'a pas. */
export function ticketTypesFrom(
  current: readonly TicketType[],
  inputs: readonly TicketTypeInput[],
  nextId: () => string,
): readonly TicketType[] {
  if (inputs.length > MAX_TICKET_TYPES) {
    throw new InvalidTicketTypeError(
      `Un événement compte ${String(MAX_TICKET_TYPES)} tarifs au plus.`,
    );
  }
  const left = new Map(current.map((type) => [type.id, type]));
  return inputs.map((input) => {
    const held = input.id === undefined ? undefined : left.get(input.id);
    if (input.id !== undefined && !left.delete(input.id)) {
      throw new UnknownEventLineError("tarif");
    }
    return ticketTypeOf(input.id ?? nextId(), input, held ?? null);
  });
}

/** « Plein tarif / Full price, 25,00 €, quota 300, 6 par commande ». */
export function sayTicketType(type: TicketType): string {
  const cents = String(type.priceCents % 100).padStart(2, "0");
  return [
    [type.name.fr, type.name.en].filter((name) => name !== undefined).join(" / "),
    `${String(Math.trunc(type.priceCents / 100))},${cents} €`,
    type.quota === null ? "sans quota" : `quota ${String(type.quota)}`,
    `${String(type.maxPerOrder)} par commande`,
    ...(type.salesOpenAt === null ? [] : [`vente dès ${readable(type.salesOpenAt)}`]),
    ...(type.salesCloseAt === null ? [] : [`jusqu'à ${readable(type.salesCloseAt)}`]),
    ...(type.vatRate === null ? [] : [`TVA ${type.vatRate.toString()}`]),
    ...(type.floorCents === null ? [] : [`plancher ${sayCents(type.floorCents)}`]),
    ...(type.ceilingCents === null ? [] : [`plafond ${sayCents(type.ceilingCents)}`]),
    ...(type.hidden ? ["caché"] : []),
  ].join(", ");
}

function ticketTypeOf(id: string, input: TicketTypeInput, held: TicketType | null): TicketType {
  const name = buildLocalized(FOLIE_EVENT_LANGUAGES, "nom du tarif", input.name);
  const of = `Tarif « ${name.fr} »`;
  if (!isWhole(input.priceCents, 0, MAX_PRICE_CENTS)) {
    throw new InvalidTicketTypeError(`${of} : le prix va de 0 à 100 000 €, au centime près.`);
  }
  if (input.quota !== null && !isWhole(input.quota, 1, MAX_QUOTA)) {
    throw new InvalidTicketTypeError(
      `${of} : le quota est un nombre entier d'au moins 1. Laissez-le vide pour ne pas limiter.`,
    );
  }
  if (!isWhole(input.maxPerOrder, 1, MAX_PER_ORDER)) {
    throw new InvalidTicketTypeError(
      `${of} : le maximum par commande va de 1 à ${String(MAX_PER_ORDER)}.`,
    );
  }
  const salesOpenAt = input.salesOpenAt === null ? null : instantOf(input.salesOpenAt);
  const salesCloseAt = input.salesCloseAt === null ? null : instantOf(input.salesCloseAt);
  if (salesOpenAt !== null && salesCloseAt !== null && salesCloseAt <= salesOpenAt) {
    throw new InvalidTicketTypeError(`${of} : la vente doit fermer après son ouverture.`);
  }
  const { priceCents, quota, maxPerOrder } = input;
  const pricing = pricingOf(name.fr, input, held);
  const templateId = held?.templateId ?? null;
  const sales = { salesOpenAt, salesCloseAt };
  return { id, name, priceCents, quota, maxPerOrder, ...sales, ...pricing, templateId };
}

type Pricing = Pick<TicketType, "vatRate" | "floorCents" | "ceilingCents" | "hidden" | "steps">;

/** Le taux, les bornes et l'échelle : saisis, sinon ceux que le tarif avait. */
function pricingOf(name: string, input: TicketTypeInput, held: TicketType | null): Pricing {
  const of = `Tarif « ${name} »`;
  const vatRate =
    input.vatRatePercent === undefined
      ? (held?.vatRate ?? null)
      : VatRate.optional(input.vatRatePercent, of);
  const floorCents = input.floorCents === undefined ? (held?.floorCents ?? null) : input.floorCents;
  const ceilingCents =
    input.ceilingCents === undefined ? (held?.ceilingCents ?? null) : input.ceilingCents;
  for (const bound of [floorCents, ceilingCents]) {
    if (bound !== null && !isWhole(bound, 0, MAX_PRICE_CENTS)) {
      throw new InvalidTicketTypeError(
        `${of} : plancher et plafond vont de 0 à 100 000 €, au centime près.`,
      );
    }
  }
  const { priceCents } = input;
  if (
    (floorCents !== null && priceCents < floorCents) ||
    (ceilingCents !== null && priceCents > ceilingCents)
  ) {
    throw new InvalidTicketTypeError(
      `${of} : le prix doit tenir entre le plancher et le plafond ; ajustez l'un ou l'autre.`,
    );
  }
  const steps = held?.steps ?? [];
  if (priceCents === 0 && steps.length > 0) {
    throw new InvalidTicketTypeError(
      `${of} : un tarif qui a une échelle de prix ne passe pas gratuit ; videz d'abord son échelle.`,
    );
  }
  assertStepsWithin({ name, floorCents, ceilingCents }, steps);
  return {
    vatRate,
    floorCents,
    ceilingCents,
    hidden: input.hidden ?? held?.hidden ?? false,
    steps,
  };
}

function isWhole(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
