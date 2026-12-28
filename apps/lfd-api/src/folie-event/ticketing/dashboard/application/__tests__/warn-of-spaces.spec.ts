import { EntityIds } from "../../../../../legal-entities/channels/readings/entity-ids.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  EventSpaces,
  WeekSessions,
  type EventSpace,
  type WeekSession,
} from "../../../../programme/channels/index.js";
import { SoldTickets } from "../../../channels/index.js";
import { WarnOfSpacesCommand, WarnOfSpacesHandler } from "../warn-of-spaces.js";

const NOW = new Date("2030-01-10T12:00:00Z");
const inHours = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
const FRUIT: EventSpace = { id: "fruit", name: "La Fruitière", maxAttendance: 140 };
const KITCHEN: EventSpace = { id: "kitchen", name: "La Petite Cuisine", maxAttendance: 90 };

class Companies extends EntityIds {
  all() {
    return Promise.resolve(["arcs"]);
  }
}
class Sessions extends WeekSessions {
  constructor(private readonly held: WeekSession) {
    super();
  }
  between() {
    return Promise.resolve([this.held]);
  }
}
class Tickets extends SoldTickets {
  constructor(private readonly sold: number) {
    super();
  }
  bySession() {
    return Promise.resolve(new Map([["s1", this.sold]]));
  }
}
class Spaces extends EventSpaces {
  constructor(private readonly held: readonly EventSpace[] | undefined) {
    super();
  }
  of() {
    return Promise.resolve(new Map(this.held === undefined ? [] : [["e1", this.held]]));
  }
}
class Bell extends StaffNotifier {
  readonly rung: StaffNotice[] = [];
  notify(notices: readonly StaffNotice[]) {
    this.rung.push(...notices);
    return Promise.resolve();
  }
}

async function warned(
  sold: number,
  spaces: readonly EventSpace[] | undefined,
  over: Partial<WeekSession> = {},
) {
  const session: WeekSession = {
    sessionId: "s1",
    eventId: "e1",
    title: "Fondance",
    posterUrl: null,
    status: "published",
    startsAt: inHours(72),
    endsAt: inHours(76),
    venueName: null,
    capacity: 230,
    featured: false,
    soldOut: false,
    sellsAfterStart: false,
    ...over,
  };
  const bell = new Bell();
  await new WarnOfSpacesHandler(
    new Companies(),
    new Sessions(session),
    new Tickets(sold),
    new Spaces(spaces),
    bell,
    new FixedClock(NOW),
  ).execute(new WarnOfSpacesCommand());
  return bell.rung;
}

describe("WarnOfSpacesHandler", () => {
  it("prévient dès que les billets dépassent les espaces attribués, pas avant", async () => {
    expect(await warned(140, [FRUIT])).toEqual([]);
    const [notice] = await warned(141, [FRUIT]);
    expect(notice).toMatchObject({
      subject: "Salle trop petite : Fondance",
      link: "/folie-event/evenements/e1",
      audience: "folie_event_programme:write",
    });
    expect(notice?.body).toContain("141 billets, et 140 places");
  });

  it("ajouter un espace puis le dépasser aussi est une autre alerte ; d'autres ventes, non", async () => {
    const key = async (sold: number, spaces: readonly EventSpace[]) =>
      (await warned(sold, spaces))[0]?.idempotencyKey;
    expect(await key(141, [FRUIT])).toBe(await key(150, [FRUIT]));
    expect(await key(231, [FRUIT, KITCHEN])).not.toBe(await key(141, [FRUIT]));
  });

  it("rappelle la veille qu'aucun espace n'est attribué ; ni avant, ni pour un lieu sans espace", async () => {
    expect(await warned(96, [])).toEqual([]);
    const [notice] = await warned(96, [], { startsAt: inHours(23) });
    expect(notice?.subject).toBe("Espaces à attribuer : Fondance");
    expect(await warned(96, undefined, { startsAt: inHours(23) })).toEqual([]);
  });

  it("ne dit rien d'un brouillon ni d'un événement annulé", async () => {
    expect(await warned(500, [FRUIT], { status: "draft" })).toEqual([]);
    expect(await warned(500, [FRUIT], { status: "cancelled" })).toEqual([]);
  });
});
