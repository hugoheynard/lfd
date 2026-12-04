import type {
  DeliveryZoneView,
  DeliveryZoneWindowsPayload,
  DeliveryZoneWindowsView,
} from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import {
  DeliveryZoneGeneratedWithoutRulesError,
  DeliveryZoneNotFoundError,
  DeliveryZoneWindowRulesOverlapError,
  DeliveryZoneWindowStepError,
} from "../../domain/delivery-zone-errors.js";
import { DeliveryZoneSchedule } from "../../domain/delivery-zone-schedule.js";
import { DeliveryZoneRepository } from "../../domain/delivery-zone.repository.js";
import { DeliveryZoneScheduleRepository } from "../../domain/ports/delivery-zone-schedule.repository.js";
import { DeliveryZoneWindowsReader } from "../../domain/ports/delivery-zone-windows.reader.js";
import { GetDeliveryZoneWindowsHandler } from "../get-delivery-zone-windows.handler.js";
import { GetDeliveryZoneWindowsQuery } from "../get-delivery-zone-windows.query.js";
import { SaveDeliveryZoneWindowsCommand } from "../save-delivery-zone-windows.command.js";
import { SaveDeliveryZoneWindowsHandler } from "../save-delivery-zone-windows.handler.js";

const ZONE_ID = "zone_1";

const MORNING = {
  weekday: "mon",
  startTime: "06:00",
  endTime: "09:00",
  slotMinutes: 60,
  badge: null,
} as const;

/** La grille en base, et ce qu'on y écrit. */
class StoredSchedules extends DeliveryZoneScheduleRepository {
  readonly written: DeliveryZoneSchedule[] = [];

  constructor(private readonly stored: DeliveryZoneSchedule | null) {
    super();
  }

  load(): Promise<DeliveryZoneSchedule | null> {
    return Promise.resolve(this.stored);
  }

  save(schedule: DeliveryZoneSchedule): Promise<void> {
    this.written.push(schedule);
    return Promise.resolve();
  }
}

class StoredWindows extends DeliveryZoneWindowsReader {
  constructor(private readonly view: DeliveryZoneWindowsView | null) {
    super();
  }

  read(): Promise<DeliveryZoneWindowsView | null> {
    return Promise.resolve(this.view);
  }
}

const emptyZone = (): DeliveryZoneSchedule =>
  DeliveryZoneSchedule.reconstitute({ zoneId: ZONE_ID, source: "commercial", rules: [] });

/** La zone `zone_1`, seule connue ; le reste du port n'est pas lu par l'enregistrement. */
class KnownZone extends DeliveryZoneRepository {
  private readonly zone: DeliveryZoneView = {
    id: ZONE_ID,
    postalPrefixes: ["73"],
    label: "Tarentaise",
    fee: { mode: "amount", cents: 500 },
  };

  list(): Promise<readonly DeliveryZoneView[]> {
    return Promise.resolve([this.zone]);
  }

  findById(id: string): Promise<DeliveryZoneView | null> {
    return Promise.resolve(id === ZONE_ID ? this.zone : null);
  }

  resolveForPostalCode(): Promise<DeliveryZoneView | null> {
    return Promise.resolve(this.zone);
  }

  create(): Promise<string> {
    return Promise.reject(new Error("non utilisé"));
  }

  update(): Promise<boolean> {
    return Promise.reject(new Error("non utilisé"));
  }

  remove(): Promise<void> {
    return Promise.reject(new Error("non utilisé"));
  }
}

function save(
  schedules: StoredSchedules,
  payload: DeliveryZoneWindowsPayload,
  events: RecordingPublisher = new RecordingPublisher(),
): Promise<void> {
  return new SaveDeliveryZoneWindowsHandler(
    new KnownZone(),
    schedules,
    events,
    new DirectUnitOfWork(),
  ).execute(new SaveDeliveryZoneWindowsCommand(ZONE_ID, payload));
}

describe("SaveDeliveryZoneWindowsHandler", () => {
  it("passe la zone en générée avec sa grille et l'écrit", async () => {
    const schedules = new StoredSchedules(emptyZone());
    await save(schedules, { source: "generated", rules: [MORNING] });
    expect(schedules.written.map((s) => s.toPersistence())).toEqual([
      { zoneId: ZONE_ID, source: "generated", rules: [MORNING] },
    ]);
  });

  it("n'écrit rien quand la grille est déjà celle-là", async () => {
    const stored = DeliveryZoneSchedule.reconstitute({
      zoneId: ZONE_ID,
      source: "generated",
      rules: [MORNING],
    });
    const schedules = new StoredSchedules(stored);
    await save(schedules, { source: "generated", rules: [MORNING] });
    expect(schedules.written).toEqual([]);
  });

  it("rejeu avec les règles dans un autre ordre : rien d'écrit, aucun fait", async () => {
    const tuesday = { ...MORNING, weekday: "tue" } as const;
    const everyday = { ...MORNING, weekday: null, startTime: "12:00", endTime: "14:00" } as const;
    // La base rend les règles dans son ordre ; l'écran les renvoie dans le sien.
    const stored = DeliveryZoneSchedule.reconstitute({
      zoneId: ZONE_ID,
      source: "generated",
      rules: [MORNING, tuesday, everyday],
    });
    const schedules = new StoredSchedules(stored);
    const events = new RecordingPublisher();
    await save(schedules, { source: "generated", rules: [tuesday, everyday, MORNING] }, events);
    expect(schedules.written).toEqual([]);
    expect(events.traced).toEqual([]);
  });

  it("refuse une zone inconnue", async () => {
    await expect(
      save(new StoredSchedules(null), { source: "generated", rules: [] }),
    ).rejects.toBeInstanceOf(DeliveryZoneNotFoundError);
  });

  it("publie la grille enregistrée au journal, sous le nom de la zone", async () => {
    const events = new RecordingPublisher();
    await save(new StoredSchedules(emptyZone()), { source: "generated", rules: [MORNING] }, events);
    expect(events.traced.map((event) => event.journalFact())).toEqual([
      {
        type: "delivery_zone.windows_updated",
        subjectType: "delivery_zone",
        subjectId: ZONE_ID,
        payload: { subjectLabel: "Tarentaise", windowSource: "generated", rules: [MORNING] },
      },
    ]);
  });

  it("ne publie rien quand la grille est déjà celle-là", async () => {
    const stored = DeliveryZoneSchedule.reconstitute({
      zoneId: ZONE_ID,
      source: "generated",
      rules: [MORNING],
    });
    const events = new RecordingPublisher();
    await save(new StoredSchedules(stored), { source: "generated", rules: [MORNING] }, events);
    expect(events.traced).toEqual([]);
  });

  it("ne publie rien quand l'enregistrement est refusé", async () => {
    const events = new RecordingPublisher();
    await expect(
      save(new StoredSchedules(emptyZone()), { source: "generated", rules: [] }, events),
    ).rejects.toBeInstanceOf(DeliveryZoneGeneratedWithoutRulesError);
    expect(events.traced).toEqual([]);
  });

  it("refuse une zone générée sans règle, sans rien écrire (409)", async () => {
    const schedules = new StoredSchedules(emptyZone());
    await expect(save(schedules, { source: "generated", rules: [] })).rejects.toBeInstanceOf(
      DeliveryZoneGeneratedWithoutRulesError,
    );
    expect(schedules.written).toEqual([]);
  });

  it("refuse un chevauchement sans rien écrire", async () => {
    const schedules = new StoredSchedules(emptyZone());
    await expect(
      save(schedules, {
        source: "generated",
        rules: [MORNING, { ...MORNING, startTime: "08:00", endTime: "10:00" }],
      }),
    ).rejects.toBeInstanceOf(DeliveryZoneWindowRulesOverlapError);
    expect(schedules.written).toEqual([]);
  });

  it("refuse un pas qui ne divise pas la plage, avant de charger la zone", async () => {
    const schedules = new StoredSchedules(null);
    await expect(
      save(schedules, { source: "generated", rules: [{ ...MORNING, slotMinutes: 50 }] }),
    ).rejects.toBeInstanceOf(DeliveryZoneWindowStepError);
  });
});

describe("GetDeliveryZoneWindowsHandler", () => {
  it("rend la grille de la zone", async () => {
    const view: DeliveryZoneWindowsView = {
      zoneId: ZONE_ID,
      source: "commercial",
      rules: [MORNING],
    };
    await expect(
      new GetDeliveryZoneWindowsHandler(new StoredWindows(view)).execute(
        new GetDeliveryZoneWindowsQuery(ZONE_ID),
      ),
    ).resolves.toEqual(view);
  });

  it("une zone inconnue est un 404, pas une grille vide", async () => {
    await expect(
      new GetDeliveryZoneWindowsHandler(new StoredWindows(null)).execute(
        new GetDeliveryZoneWindowsQuery(ZONE_ID),
      ),
    ).rejects.toBeInstanceOf(DeliveryZoneNotFoundError);
  });
});
