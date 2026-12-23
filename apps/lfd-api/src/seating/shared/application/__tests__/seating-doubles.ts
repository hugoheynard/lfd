import {
  RegisteredSeatingApplications,
  SeatingApplication,
  type SeatingBooking,
  type SeatingSource,
  type SeatingSubject,
} from "../../../channels/subjects/index.js";
import { SeatingPlan, type PlanSnapshot } from "../../../plan/domain/entities/seating-plan.js";
import { SeatingPlanAlreadyOpenError } from "../../../plan/domain/errors/plan-errors.js";
import {
  SeatingPlanRepository,
  type LiveBookings,
} from "../../../plan/domain/ports/seating-plan.repository.js";
import { SeatingRoom, type RoomSnapshot } from "../../../room/domain/entities/seating-room.js";
import { SeatingRoomRepository } from "../../../room/domain/ports/seating-room.repository.js";
import { SeatingWalls } from "../seating-walls.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";

export const INSIDER = "staff-insider";
export const PLACE: SeatingRef = { type: "venue", id: "v1" };
export const SESSION: SeatingRef = { type: "session", id: "s1" };

/** Une application en mémoire : une soirée `s1`, un lieu `v1`, vus du seul {@link INSIDER}. */
export class OneEveningApplication extends SeatingApplication {
  readonly subjectType = SESSION.type;
  readonly placeType = PLACE.type;
  bookings: readonly SeatingBooking[] = [];
  endsAt = new Date();
  sources: readonly SeatingSource[] = [];
  /** Les remplacés, convives ou réservations : la fin du sujet de leur remplaçant. */
  readonly awaited = new Map<string, Date>();

  /** @param log partagé avec le dépôt, pour lire l'ordre des appels. */
  constructor(readonly log: string[] = []) {
    super();
  }

  subject(id: string, staffUserId: string): Promise<SeatingSubject | null> {
    const startsAt = new Date();
    return Promise.resolve(
      id === SESSION.id && staffUserId === INSIDER
        ? {
            label: "Soirée",
            place: PLACE,
            startsAt,
            endsAt: this.endsAt,
            categories: [
              { id: "dinner", name: "Dîner" },
              { id: "entry", name: "Entrée" },
            ],
          }
        : null,
    );
  }

  managesPlace(id: string, staffUserId: string): Promise<boolean> {
    return Promise.resolve(id === PLACE.id && staffUserId === INSIDER);
  }

  liveBookings(): Promise<readonly SeatingBooking[]> {
    this.log.push("live");
    return Promise.resolve(this.bookings);
  }

  endsOf(ids: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === SESSION.id).map((id) => [id, this.endsAt] as const)),
    );
  }

  sourcesFor(): Promise<readonly SeatingSource[]> {
    return Promise.resolve(this.sources);
  }

  replacedGuests(_id: string, refs: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(new Map([...this.awaited].filter(([ref]) => refs.includes(ref))));
  }

  replacedBookings(id: string, refs: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return this.replacedGuests(id, refs);
  }
}

export function wallsOf(application: SeatingApplication): SeatingWalls {
  return new SeatingWalls(new RegisteredSeatingApplications([application]));
}

/** Un seul plan en mémoire ; `saves` compte ses écritures. */
export class InMemoryPlans extends SeatingPlanRepository {
  saves = 0;

  constructor(
    public row: PlanSnapshot | null,
    private readonly log: string[] = [],
  ) {
    super();
  }

  async load(_subject: SeatingRef, live: LiveBookings): Promise<SeatingPlan | null> {
    this.log.push("lock");
    return this.row === null ? null : SeatingPlan.rehydrate(this.row, await live());
  }

  open(plan: SeatingPlan): Promise<void> {
    if (this.row !== null) {
      return Promise.reject(new SeatingPlanAlreadyOpenError());
    }
    return this.save(plan);
  }

  save(plan: SeatingPlan): Promise<void> {
    this.saves += 1;
    this.row = plan.toPersistence();
    return Promise.resolve();
  }
}

export class InMemoryRooms extends SeatingRoomRepository {
  readonly rows = new Map<string, RoomSnapshot>();

  constructor(...rooms: readonly RoomSnapshot[]) {
    super();
    rooms.forEach((room) => this.rows.set(room.id, room));
  }

  load(id: string): Promise<SeatingRoom | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : SeatingRoom.rehydrate(row));
  }

  save(room: SeatingRoom): Promise<void> {
    this.rows.set(room.id, room.toPersistence());
    return Promise.resolve();
  }
}
