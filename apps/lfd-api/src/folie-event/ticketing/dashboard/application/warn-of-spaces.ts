import { staffPermission } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityIds } from "../../../../legal-entities/channels/readings/entity-ids.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  EventSpaces,
  WeekSessions,
  type EventSpace,
  type WeekSession,
} from "../../../programme/channels/index.js";
import { SoldTickets } from "../../channels/index.js";
import { roomIn, spaceFit } from "../domain/space-fit.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Un événement ne se prépare pas plus d'un an d'avance. */
const AHEAD_MS = 366 * DAY_MS;
const SHORT = "folie_event_session.spaces_short";
const UNASSIGNED = "folie_event_session.spaces_unassigned";

export class WarnOfSpacesCommand {}

/**
 * **Prévient l'équipe quand les salles ne suivent pas les ventes** (`plan-des-salles.md`,
 * « Attribuer après la vente ») : les espaces attribués ne suffisent plus, ou aucun ne
 * l'est la veille. Appelé chaque heure par le cron ; ne change rien.
 *
 * La clé de chaque alerte fait qu'elle ne sonne qu'une fois. Celle d'une salle trop petite
 * porte les espaces attribués : en ajouter un, puis le dépasser aussi, sonne à nouveau.
 *
 * @returns combien de séances sont à signaler, déjà signalées comprises.
 */
@CommandHandler(WarnOfSpacesCommand)
export class WarnOfSpacesHandler implements ICommandHandler<WarnOfSpacesCommand, number> {
  constructor(
    private readonly entities: EntityIds,
    private readonly sessions: WeekSessions,
    private readonly tickets: SoldTickets,
    private readonly spaces: EventSpaces,
    private readonly notifier: StaffNotifier,
    private readonly clock: Clock,
  ) {}

  async execute(_command: WarnOfSpacesCommand): Promise<number> {
    const now = this.clock.now();
    const companies = await this.entities.all();
    const until = new Date(now.getTime() + AHEAD_MS);
    const coming = (await this.sessions.between(now, until, companies)).filter(
      ({ status }) => status === "published" || status === "paused",
    );
    if (coming.length === 0) {
      return 0;
    }
    const eventIds = [...new Set(coming.map(({ eventId }) => eventId))];
    const sold = await this.tickets.bySession(eventIds, companies);
    const spaces = await this.spaces.of(eventIds, companies);
    const notices = coming.flatMap((session) => {
      const count = sold.get(session.sessionId) ?? 0;
      return noticeOf(session, count, spaces.get(session.eventId), now) ?? [];
    });
    if (notices.length > 0) {
      await this.notifier.notify(notices);
    }
    return notices.length;
  }
}

function noticeOf(
  session: WeekSession,
  sold: number,
  spaces: readonly EventSpace[] | undefined,
  now: Date,
): StaffNotice | null {
  const fit = spaceFit(sold, spaces);
  const shared = {
    link: `/folie-event/evenements/${session.eventId}`,
    occurredAt: now,
    audience: staffPermission("folie_event_programme", "write"),
  };
  if (fit === "short" && spaces !== undefined) {
    const held = spaces.map(({ id }) => id).join("+");
    const names = spaces.map(({ name }) => name).join(", ");
    return {
      ...shared,
      kind: SHORT,
      subject: `Salle trop petite : ${session.title}`,
      body: `${String(sold)} billets, et ${String(roomIn(spaces))} places dans les espaces attribués (${names}) : ajoutez un espace.`,
      idempotencyKey: `notification:${SHORT}:${session.sessionId}:${held}`,
    };
  }
  if (fit === "unassigned" && session.startsAt.getTime() - now.getTime() < DAY_MS) {
    return {
      ...shared,
      kind: UNASSIGNED,
      subject: `Espaces à attribuer : ${session.title}`,
      body: `L'événement a lieu dans moins de 24 heures, ${String(sold)} billets sont pris, et aucun espace n'est attribué.`,
      idempotencyKey: `notification:${UNASSIGNED}:${session.sessionId}`,
    };
  }
  return null;
}
