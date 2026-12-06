import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import type { DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  PlannedColumnPlacement,
  type PlannedColumnPlacementOutcome,
  type PlannedColumnPlacementRequest,
} from "../../../../channels/commerce/planned-column-placement.js";
import { IsoDate } from "../../../../basket/domain/value-objects/iso-date.js";
import { PlannedColumn } from "../../../domain/entities/planned-column.js";
import { PlannedLine } from "../../../domain/value-objects/planned-line.js";
import { ConversionSchedule } from "../../services/conversion-schedule.js";
import { PlannedColumnConversion } from "../../services/planned-column-conversion.js";
import {
  FixedDayClosures,
  InMemoryPlannedColumns,
  RecordingBasketCheck,
} from "../../__tests__/planner-doubles.js";
import { SweepPlannedColumnsHandler } from "../sweep-planned-columns.handler.js";

// Les instants ne sont comparés qu'à l'horloge doublée : « aujourd'hui » = 2026-12-01 à Paris.
const NOW = new Date("2026-12-01T08:00:00.000Z");
const TODAY = IsoDate.fromString("2026-12-01");
/**
 * Un gel rangé cinq minutes avant l'horloge, sur une colonne du jour même :
 * sa veille à 23 h 45 est passée, le balayage la juge à l'instant.
 */
const DUE_CONVERTS_AT = new Date(NOW.getTime() - 5 * 60_000);
/** Un gel rangé vingt minutes avant l'horloge : au-delà de la marge. */
const LATE_CONVERTS_AT = new Date(NOW.getTime() - 20 * 60_000);

/** Une passation qui n'aurait jamais dû être appelée : elle note la demande. */
class RecordingPlacement extends PlannedColumnPlacement {
  readonly asked: PlannedColumnPlacementRequest[] = [];

  place(request: PlannedColumnPlacementRequest): Promise<PlannedColumnPlacementOutcome> {
    this.asked.push(request);
    return Promise.resolve({ kind: "placed", orderId: "order_1", orderNumber: "C-1" });
  }
}

class RecordingDurable extends DurablePublisher {
  readonly facts: DurableFact[] = [];

  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

/** Le lendemain : sa fermeture générale tombe aujourd'hui à 11 h (Paris, UTC+1). */
const TOMORROW = TODAY.plusDays(1).value;
const GENERAL_CLOSES = new Date("2026-12-01T10:00:00.000Z");

function scene(closures = new FixedDayClosures({ [TOMORROW]: GENERAL_CLOSES })) {
  const columns = new InMemoryPlannedColumns();
  const clock = new FixedClock(NOW);
  const placement = new RecordingPlacement();
  const durable = new RecordingDurable();
  const handler = new SweepPlannedColumnsHandler(
    columns,
    new ConversionSchedule(new RecordingBasketCheck({}), closures),
    new PlannedColumnConversion(placement, columns, durable, new DirectUnitOfWork(), clock),
    clock,
  );
  return { columns, placement, durable, handler };
}

/** Une colonne sans acheminement, écrite (version 1), avec son instant rangé. */
async function seed(
  columns: InMemoryPlannedColumns,
  id: string,
  skus: readonly string[],
  convertsAt: Date | null,
  inDays = 1,
): Promise<void> {
  const column = PlannedColumn.open(
    {
      id,
      buyerUserId: "user_1",
      companyId: "chalet",
      serviceDay: TODAY.plusDays(inDays),
      routing: null,
    },
    TODAY,
  );
  column.replaceLines(
    skus.map((sku) => PlannedLine.create(sku, 10)),
    { now: NOW, today: TODAY },
  );
  column.scheduleConversion(convertsAt);
  await columns.save(column, NOW);
}

describe("SweepPlannedColumnsHandler — une colonne jamais acheminée", () => {
  it("son gel atteint, elle est manquée avec sa trace, et la cloche sonne", async () => {
    const { columns, handler, placement, durable } = scene();
    await seed(columns, "nowhere", ["CRO"], DUE_CONVERTS_AT, 0);
    expect(await handler.execute()).toMatchObject({ missed: 1, placed: 0 });
    expect(placement.asked).toEqual([]);
    expect(columns.rows.get("nowhere")?.snapshot()).toMatchObject({
      status: "missed",
      refusal: {
        cause: "no_routing",
        reason: "Mode et heure jamais choisis avant la fermeture du jour.",
      },
    });
    expect(durable.facts).toEqual([
      expect.objectContaining({
        key: "recurring.planned_column_missed:nowhere",
        payload: expect.objectContaining({ cause: "no_routing" }) as unknown,
      }),
    ]);
  });

  it("au-delà de la marge, elle est manquée de même", async () => {
    const { columns, handler } = scene();
    await seed(columns, "late", ["CRO"], LATE_CONVERTS_AT);
    expect(await handler.execute()).toMatchObject({ missed: 1 });
    expect(columns.rows.get("late")?.snapshot().refusal?.cause).toBe("no_routing");
  });

  it("rejoué, ne la manque pas deux fois", async () => {
    const { columns, handler, durable } = scene();
    await seed(columns, "nowhere", ["CRO"], DUE_CONVERTS_AT, 0);
    await handler.execute();
    expect(await handler.execute()).toMatchObject({ due: 0, missed: 0 });
    expect(durable.facts).toHaveLength(1);
  });

  it("avant la fermeture générale, elle reste brouillon et range cette fermeture", async () => {
    const { columns, handler, durable } = scene();
    await seed(columns, "early", ["CRO"], null);
    expect(await handler.execute()).toMatchObject({ missed: 0, rescheduled: 1 });
    expect(columns.rows.get("early")?.snapshot()).toMatchObject({
      status: "draft",
      convertsAt: GENERAL_CLOSES,
    });
    expect(durable.facts).toEqual([]);
  });

  it("la fermeture générale passée, elle est manquée — pas avant", async () => {
    const closures = new FixedDayClosures({ [TOMORROW]: new Date(NOW.getTime() - 60_000) });
    const { columns, handler } = scene(closures);
    await seed(columns, "after", ["CRO"], GENERAL_CLOSES);
    expect(await handler.execute()).toMatchObject({ missed: 1 });
    expect(columns.rows.get("after")?.snapshot().refusal?.cause).toBe("no_routing");
  });

  it("sans fermeture générale connue, la veille à 23 h 45 (Q9)", async () => {
    const { columns, handler } = scene(new FixedDayClosures());
    await seed(columns, "eve", ["CRO"], null);
    await handler.execute();
    expect(columns.rows.get("eve")?.convertsAt).toEqual(new Date("2026-12-01T22:45:00.000Z"));
  });

  it("le commerce en panne : l'instant rangé est gardé, rien n'est manqué ni réécrit", async () => {
    const { columns, handler, durable } = scene(new FixedDayClosures({}, true));
    await seed(columns, "kept", ["CRO"], GENERAL_CLOSES);
    expect(await handler.execute()).toMatchObject({ missed: 0, rescheduled: 0 });
    expect(columns.rows.get("kept")?.snapshot()).toMatchObject({
      status: "draft",
      convertsAt: GENERAL_CLOSES,
      version: 1,
    });
    expect(durable.facts).toEqual([]);
  });

  it("vide, elle reste brouillon comme toute colonne vide", async () => {
    const { columns, handler, durable } = scene();
    await seed(columns, "empty", [], null);
    expect(await handler.execute()).toMatchObject({ due: 0, missed: 0 });
    expect(columns.rows.get("empty")?.snapshot().status).toBe("draft");
    expect(durable.facts).toEqual([]);
  });
});
