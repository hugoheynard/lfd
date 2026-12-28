import type { ProgrammeDesk, ProgrammeFact } from "../../shared/application/programme-desk.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import type { Clock } from "../../../../platform/time/clock.js";
import type { Event } from "../domain/entities/event.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EVENT_SUBJECT } from "../domain/event-facts.js";
import type { EventRepository } from "../domain/ports/event.repository.js";

/** Le fait d'un geste sur un événement ; son numéro l'accompagne toujours. */
export function eventFact(
  event: Event,
  type: ProgrammeFact["type"],
  details: Readonly<Record<string, unknown>> = {},
): ProgrammeFact {
  return {
    type,
    subjectType: EVENT_SUBJECT,
    subjectId: event.id,
    subjectLabel: event.title,
    legalEntityId: event.legalEntityId,
    details: { number: event.number, ...details },
  };
}

export interface EventWriting {
  readonly desk: ProgrammeDesk;
  readonly events: EventRepository;
  readonly clock: Clock;
}

interface EventTarget {
  readonly id: string;
  readonly staffUserId: string;
}

type EventGesture = (event: Event) => ProgrammeFact | null | Promise<ProgrammeFact | null>;

/** Charge, mute par `work`, enregistre et journalise ; un geste sans effet n'écrit rien. */
export function changeEvent(
  { clock, ...writing }: EventWriting,
  target: EventTarget,
  work: EventGesture,
): Promise<void> {
  return writeEvent(writing, target, work, (event, scope) =>
    writing.events.save(event, scope, clock.now()),
  );
}

/** Comme {@link changeEvent}, pour un geste qui ne change que l'état. */
export function moveEvent(
  writing: Omit<EventWriting, "clock">,
  target: EventTarget,
  work: EventGesture,
): Promise<void> {
  return writeEvent(writing, target, work, (event, scope) =>
    writing.events.saveStandings([event], scope),
  );
}

async function writeEvent(
  { desk, events }: Omit<EventWriting, "clock">,
  target: EventTarget,
  work: EventGesture,
  save: (event: Event, scope: CompanyScope) => Promise<void>,
): Promise<void> {
  const scope = await desk.scopeOf(target.staffUserId);
  await desk.write(async () => {
    const event = await events.load(target.id, scope);
    if (event === null) {
      throw new EventNotFoundError();
    }
    const fact = await work(event);
    if (fact !== null) {
      await save(event, scope);
    }
    return fact;
  });
}
