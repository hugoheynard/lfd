import type { PlannedRoutingPayload } from "@lfd/shop-contracts";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { FixedStanding } from "../../../../occurrence/application/__tests__/recurring-doubles.js";
import {
  PlannedRoutingRequiredError,
  PlannedWindowTakenError,
} from "../../../domain/errors/planned-column-errors.js";
import { ConversionSchedule } from "../../services/conversion-schedule.js";
import { PlannerWall } from "../../services/planner-wall.js";
import {
  FixedDayClosures,
  FixedPlannerAccess,
  InMemoryPlannedColumns,
  RecordingBasketCheck,
} from "../../__tests__/planner-doubles.js";
import { OpenPlannedColumnCommand } from "../open-planned-column.command.js";
import { OpenPlannedColumnHandler } from "../open-planned-column.handler.js";
import { PutPlannedColumnCommand } from "../put-planned-column.command.js";
import { PutPlannedColumnHandler } from "../put-planned-column.handler.js";

// Les jours ne sont comparés qu'à l'horloge doublée : « aujourd'hui » = 2026-12-01 à Paris.
const NOW = new Date("2026-12-01T08:00:00.000Z");
const DAY = "2026-12-03";
/** La veille du jour servi à 23 h 45, à Paris (UTC+1). */
const EVE = new Date("2026-12-02T22:45:00.000Z");
/** La fermeture générale du jour : la veille à midi (Paris, UTC+1). */
const GENERAL_CLOSES = new Date("2026-12-02T11:00:00.000Z");
/** Le seigle ferme la veille à 10 h : il ne compte pas tant que rien n'est choisi. */
const RYE_CLOSES = new Date("2026-12-02T09:00:00.000Z");
const MORNING: PlannedRoutingPayload = {
  method: "pickup",
  deliveryAddress: null,
  pickupAddressId: "pickup_1",
  window: { start: "07:00", end: "09:00" },
};

function scene(closures = new FixedDayClosures({ [DAY]: GENERAL_CLOSES })) {
  const columns = new InMemoryPlannedColumns();
  const wall = new PlannerWall(
    new FixedStanding(new Set(["user_1/chalet"])),
    new FixedPlannerAccess(),
  );
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const check = new RecordingBasketCheck({ SEIGLE: { closesAt: RYE_CLOSES } });
  return {
    columns,
    check,
    closures,
    open: new OpenPlannedColumnHandler(
      wall,
      columns,
      new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
      uow,
      new FixedIdGenerator("col"),
      clock,
    ),
    put: new PutPlannedColumnHandler(
      wall,
      columns,
      new ConversionSchedule(check, closures),
      uow,
      clock,
    ),
  };
}

let intents = 0;
const openCommand = (routing: PlannedRoutingPayload | null = null) =>
  new OpenPlannedColumnCommand(
    "user_1",
    "chalet",
    { day: DAY, routing },
    `intent-${String((intents += 1))}`,
  );
const putCommand = (
  id: string,
  version: number,
  routing: PlannedRoutingPayload | null,
  skus: readonly string[] = ["CRO-01"],
) =>
  new PutPlannedColumnCommand("user_1", "chalet", id, {
    version,
    routing,
    lines: skus.map((sku) => ({ sku, quantity: 10 })),
  });

describe("Ouvrir et écrire une colonne avant le choix du mode et de l'heure", () => {
  it("deux brouillons sans créneau le même jour font deux colonnes", async () => {
    const { open, columns } = scene();
    const first = await open.execute(openCommand());
    const second = await open.execute(openCommand());
    expect(first.id).not.toBe(second.id);
    expect(columns.rows.get(first.id)?.snapshot().routing).toBeNull();
  });

  it("sans acheminement, se gèle à la fermeture générale du jour, sans demander ses lignes", async () => {
    const { open, put, columns, check, closures } = scene();
    const { id } = await open.execute(openCommand());
    await put.execute(putCommand(id, 1, null, ["SEIGLE"]));
    expect(columns.rows.get(id)?.convertsAt).toEqual(GENERAL_CLOSES);
    expect(closures.asked).toEqual([[DAY]]);
    expect(check.asked).toEqual([]);
  });

  it("sans fermeture générale connue, se gèle la veille à 23 h 45 (Q9)", async () => {
    const { open, put, columns } = scene(new FixedDayClosures());
    const { id } = await open.execute(openCommand());
    await put.execute(putCommand(id, 1, null, ["SEIGLE"]));
    expect(columns.rows.get(id)?.convertsAt).toEqual(EVE);
  });

  it("le commerce en panne : la colonne s'écrit, sans instant inventé", async () => {
    const { open, put, columns } = scene(new FixedDayClosures({}, true));
    const { id } = await open.execute(openCommand());
    expect(await put.execute(putCommand(id, 1, null, ["SEIGLE"]))).toEqual({ version: 2 });
    expect(columns.rows.get(id)?.convertsAt).toBeNull();
  });

  it("choisit son acheminement ensuite, et son instant suit alors ses lignes", async () => {
    const { open, put, columns } = scene();
    const { id } = await open.execute(openCommand());
    await put.execute(putCommand(id, 1, null, ["SEIGLE"]));
    expect(await put.execute(putCommand(id, 2, MORNING, ["SEIGLE"]))).toEqual({ version: 3 });
    expect(columns.rows.get(id)?.snapshot().routing).toEqual(MORNING);
    expect(columns.rows.get(id)?.convertsAt).toEqual(new Date("2026-12-02T08:45:00.000Z"));
  });

  it("refuse de retirer un acheminement choisi", async () => {
    const { open, put } = scene();
    const { id } = await open.execute(openCommand(MORNING));
    await expect(put.execute(putCommand(id, 1, null))).rejects.toThrow(PlannedRoutingRequiredError);
  });

  it("choisir un créneau déjà pris par une autre colonne du jour est refusé", async () => {
    const { open, put } = scene();
    await open.execute(openCommand(MORNING));
    const { id } = await open.execute(openCommand());
    await expect(put.execute(putCommand(id, 1, MORNING))).rejects.toThrow(PlannedWindowTakenError);
  });
});
