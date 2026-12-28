import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  RegisteredSeatingApplications,
  type SeatingBooking,
  type SeatingRef,
} from "../../../channels/subjects/index.js";
import { booking } from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import { OneEveningApplication } from "../../../shared/application/__tests__/seating-doubles.js";
import { IncompleteServiceSweepError } from "../../domain/errors/service-errors.js";
import { ServiceDataEraser, type ErasedCounts } from "../../domain/ports/service-data.eraser.js";
import { RETENTION_DAYS } from "../../domain/retention.js";
import type { HeldData } from "../../domain/services/obsolete-data.js";
import { SWEEP_SUBJECTS, SweepServiceDataHandler } from "../sweep-service-data.js";

const DAY_MS = 86_400_000;
const NOW = new Date();

/** Des soirées en mémoire ; `ends` dit lesquelles existent encore. */
class Evenings extends OneEveningApplication {
  readonly ends = new Map<string, Date>();
  readonly broken = new Set<string>();
  endsBroken = false;

  override endsOf(): Promise<ReadonlyMap<string, Date>> {
    return this.endsBroken ? Promise.reject(new Error("base muette")) : Promise.resolve(this.ends);
  }

  override liveBookings(id = ""): Promise<readonly SeatingBooking[]> {
    return this.broken.has(id)
      ? Promise.reject(new Error("base muette"))
      : Promise.resolve(this.bookings);
  }
}

class InMemoryEraser extends ServiceDataEraser {
  readonly erasedAll: string[] = [];
  readonly erased: { readonly id: string; readonly obsolete: HeldData }[] = [];
  pages = 0;

  constructor(
    private readonly subjects: readonly SeatingRef[],
    private readonly held: HeldData,
  ) {
    super();
  }

  subjectsAfter(after: SeatingRef | null, limit: number): Promise<readonly SeatingRef[]> {
    this.pages += 1;
    const from = after === null ? 0 : this.subjects.findIndex(({ id }) => id === after.id) + 1;
    return Promise.resolve(this.subjects.slice(from, from + limit));
  }

  heldBy(): Promise<HeldData> {
    return Promise.resolve(this.held);
  }

  eraseAll({ id }: SeatingRef): Promise<ErasedCounts> {
    this.erasedAll.push(id);
    return Promise.resolve({ allergies: 1, celebrations: 1 });
  }

  erase({ id }: SeatingRef, obsolete: HeldData): Promise<ErasedCounts> {
    this.erased.push({ id, obsolete });
    return Promise.resolve({
      allergies: obsolete.answers.length,
      celebrations: obsolete.bookingRefs.length,
    });
  }
}

const evening = (id: string, type = "session"): SeatingRef => ({ type, id });
const HELD: HeldData = {
  answers: [
    { guestRef: "a1", personRev: 0 },
    { guestRef: "a2", personRev: 9 },
  ],
  bookingRefs: ["a", "morte"],
};

function scene(subjects: readonly SeatingRef[]) {
  const evenings = new Evenings();
  evenings.bookings = [booking("a", 2)];
  const eraser = new InMemoryEraser(subjects, HELD);
  const sweep = () =>
    new SweepServiceDataHandler(
      new RegisteredSeatingApplications([evenings]),
      eraser,
      new FixedClock(NOW),
    ).execute();
  return { evenings, eraser, sweep };
}

const endedDaysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

describe("l'effacement", () => {
  it("à l'échéance ou pour un sujet inconnu, tout ; avant, seulement ce qui ne vaut plus", async () => {
    const { evenings, eraser, sweep } = scene([
      evening("past"),
      evening("tonight"),
      evening("lost"),
    ]);
    evenings.ends.set("past", endedDaysAgo(RETENTION_DAYS));
    evenings.ends.set("tonight", endedDaysAgo(RETENTION_DAYS - 1));
    expect(await sweep()).toEqual({ subjects: 3, allergies: 3, celebrations: 3 });
    expect(eraser.erasedAll).toEqual(["past", "lost"]);
    expect(eraser.erased).toEqual([
      {
        id: "tonight",
        obsolete: { answers: [{ guestRef: "a2", personRev: 9 }], bookingRefs: ["morte"] },
      },
    ]);
  });

  it("un report attend la reprise de son plan, jusqu'à l'échéance de la nouvelle date", async () => {
    const { evenings, eraser, sweep } = scene([evening("past")]);
    evenings.ends.set("past", endedDaysAgo(RETENTION_DAYS));
    evenings.awaited.set("a1", NOW).set("morte", NOW).set("a2", endedDaysAgo(RETENTION_DAYS));
    expect(await sweep()).toMatchObject({ allergies: 1, celebrations: 1 });
    expect(eraser.erasedAll).toEqual([]);
    expect(eraser.erased).toEqual([
      {
        id: "past",
        obsolete: { answers: [{ guestRef: "a2", personRev: 9 }], bookingRefs: ["a"] },
      },
    ]);
  });

  it("une panne de la lecture des vivants n'efface rien, laisse passer les autres, et alerte", async () => {
    const { evenings, eraser, sweep } = scene([evening("down"), evening("past")]);
    evenings.ends.set("down", NOW).set("past", endedDaysAgo(RETENTION_DAYS));
    evenings.broken.add("down");
    await expect(sweep()).rejects.toThrow(IncompleteServiceSweepError);
    expect(eraser.erased).toEqual([]);
    expect(eraser.erasedAll).toEqual(["past"]);
  });

  it("sans les fins, ou sans application qui réponde, rien ne s'efface", async () => {
    const down = scene([evening("past")]);
    down.evenings.endsBroken = true;
    await expect(down.sweep()).rejects.toThrow(IncompleteServiceSweepError);
    const unserved = scene([evening("x", "bal")]);
    await expect(unserved.sweep()).rejects.toThrow(/1 sujet/u);
    expect([...down.eraser.erasedAll, ...unserved.eraser.erasedAll]).toEqual([]);
  });

  it("enchaîne les tranches jusqu'au dernier sujet", async () => {
    const all = Array.from({ length: SWEEP_SUBJECTS + 1 }, (_, index) =>
      evening(`s${String(index)}`),
    );
    const { eraser, sweep } = scene(all);
    expect((await sweep()).subjects).toBe(SWEEP_SUBJECTS + 1);
    expect(eraser.pages).toBe(2);
    expect(eraser.erasedAll).toHaveLength(SWEEP_SUBJECTS + 1);
  });
});
