import { instantToLocal } from "@lfd/contracts";

import { CopyDayRequiredError, QuotaAboveCapacityError } from "../errors/event-errors.js";
import { daysBetween, instantOf, shifted } from "../value-objects/paris-moment.js";
import type { ChoiceIds } from "./event-choices.js";
import { detailsChanges, type EventDetails } from "./event-details.js";
import { samePayment, type PaymentSettings } from "./event-payment.js";
import { sayTheSame } from "./line-changes.js";
import type { PriceStep } from "./price-ladder.js";
import {
  minutesBetween,
  saySession,
  sessionsFrom,
  totalCapacity,
  type Session,
  type SessionInput,
} from "./session-list.js";
import { sayTicketType, type TicketType } from "./ticket-type-list.js";

/** Ce que l'équipe saisit : la fiche, les séances, les tarifs et comment l'événement se paie. */
export interface EventContent {
  readonly details: EventDetails;
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  readonly payment: PaymentSettings;
}

export interface CopyTarget {
  readonly day: string | null;
  readonly slug: string;
  readonly nextId: () => string;
}

/** Sans séance, rien à comparer : les tarifs peuvent se saisir d'abord. */
export function assertQuotasHold({ sessions, ticketTypes }: EventContent): void {
  if (sessions.length === 0) {
    return;
  }
  assertQuotasWithin(totalCapacity(sessions), ticketTypes);
}

export function assertQuotasWithin(
  capacity: number,
  ticketTypes: readonly Pick<TicketType, "name" | "quota">[],
): void {
  for (const { name, quota } of ticketTypes) {
    if (quota !== null && quota > capacity) {
      throw new QuotaAboveCapacityError(name.fr, quota, capacity);
    }
  }
}

/**
 * Le même contenu, ses séances et ses dates de vente décalées pour que la
 * première séance tombe `day`. Les horaires restent : 22 h reste 22 h. La date
 * d'ouverture de la page ne suit pas. L'échelle de prix suit, ses dates
 * décalées comme la vente ; un changement à la main reste à l'original : il
 * disait « maintenant », pas une date de la soirée.
 *
 * @throws {CopyDayRequiredError} il y a des séances, et aucun jour n'est donné.
 */
export function copiedContent(
  { details, sessions, ticketTypes, payment }: EventContent,
  to: CopyTarget,
  choices: ChoiceIds,
): EventContent {
  const days = daysUntil(sessions, to.day);
  const moved = (instant: Date | null) =>
    instant === null ? null : instantOf(shifted(instant, days));
  return {
    details: { ...details, ...choices, slug: to.slug, opensAt: null },
    sessions: sessionsFrom(
      [],
      sessions.map((session) => shiftedInput(session, days)),
      to.nextId,
    ),
    ticketTypes: ticketTypes.map((type) => ({
      ...type,
      id: to.nextId(),
      // La copie est un événement isolé : aucun rendez-vous ne la réécrit.
      templateId: null,
      salesOpenAt: moved(type.salesOpenAt),
      salesCloseAt: moved(type.salesCloseAt),
      steps: type.steps
        .filter((step) => step.manualBy === null)
        .map((step): PriceStep => ({ ...step, id: to.nextId(), fromAt: moved(step.fromAt) })),
    })),
    payment,
  };
}

/**
 * Le contenu réécrit garde l'adresse de la page, sa couleur — aucun rendez-vous
 * n'en donne — et les identifiants des lignes qui restent : une séance par son rang, un tarif par le modèle dont il est la
 * copie. Un code promo vise un tarif par son identifiant : au rang, retirer un
 * tarif en ferait remiser un autre.
 */
export function withKeptIds(held: EventContent, next: EventContent): EventContent {
  const copies = new Map(held.ticketTypes.map((line) => [line.templateId ?? null, line.id]));
  return {
    details: {
      ...next.details,
      slug: held.details.slug,
      posterColor: held.details.posterColor,
    },
    sessions: next.sessions.map((line, i) => ({ ...line, id: held.sessions[i]?.id ?? line.id })),
    ticketTypes: next.ticketTypes.map((line) => {
      const template = line.templateId ?? null;
      return { ...line, id: (template === null ? undefined : copies.get(template)) ?? line.id };
    }),
    payment: next.payment,
  };
}

/** Les deux contenus disent-ils la même chose, aux identifiants près ? */
export function saysTheSame(a: EventContent, b: EventContent): boolean {
  return (
    detailsChanges(a.details, b.details) === null &&
    sayTheSame(a.sessions, b.sessions, saySession) &&
    sayTheSame(a.ticketTypes, b.ticketTypes, sayTicketType) &&
    samePayment(a.payment, b.payment)
  );
}

function daysUntil([first]: readonly Session[], day: string | null): number {
  if (first === undefined) {
    return 0;
  }
  if (day === null) {
    throw new CopyDayRequiredError();
  }
  return daysBetween(instantToLocal(first.startsAt).day, day);
}

function shiftedInput(session: Session, days: number): SessionInput {
  const { day, time } = shifted(session.startsAt, days);
  return {
    day,
    startTime: time,
    durationMinutes: minutesBetween(session.startsAt, session.endsAt),
    doorsMinutesBefore: minutesBetween(session.doorsAt, session.startsAt),
    capacity: session.capacity,
  };
}
