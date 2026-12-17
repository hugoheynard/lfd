import { buildLocalized } from "../../../../../platform/i18n/localized-text.js";
import {
  FOLIE_EVENT_LANGUAGES,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { InvalidTicketTypeError, UnknownEventLineError } from "../errors/event-errors.js";
import { instantOf, readable, type ParisMoment } from "../value-objects/paris-moment.js";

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
}

export interface TicketType {
  readonly id: string;
  readonly name: LocalizedText;
  readonly priceCents: number;
  readonly quota: number | null;
  readonly maxPerOrder: number;
  readonly salesOpenAt: Date | null;
  readonly salesCloseAt: Date | null;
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
  const left = new Set(current.map((type) => type.id));
  return inputs.map((input) => {
    if (input.id !== undefined && !left.delete(input.id)) {
      throw new UnknownEventLineError("tarif");
    }
    return ticketTypeOf(input.id ?? nextId(), input);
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
  ].join(", ");
}

function ticketTypeOf(id: string, input: TicketTypeInput): TicketType {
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
  return { id, name, priceCents, quota, maxPerOrder, salesOpenAt, salesCloseAt };
}

function isWhole(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
