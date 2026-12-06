import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { IsoDate } from "../../../../basket/domain/value-objects/iso-date.js";
import { FixedStanding } from "../../../../occurrence/application/__tests__/recurring-doubles.js";
import { PlannedColumn } from "../../../domain/entities/planned-column.js";
import { PlannedLine } from "../../../domain/value-objects/planned-line.js";
import { InMemoryPlannedColumns } from "../../__tests__/planner-doubles.js";
import { PlannedColumnRoutingReminder } from "../../services/planned-column-routing-reminder.js";
import {
  RemindUnroutedPlannedColumnsHandler,
  ROUTING_REMINDER_LEAD_MS,
} from "../remind-unrouted-planned-columns.handler.js";

// Les instants ne sont comparés qu'à l'horloge doublée : « aujourd'hui » = 2026-12-01 à Paris.
const NOW = new Date("2026-12-01T08:00:00.000Z");
const TODAY = IsoDate.fromString("2026-12-01");
const MINUTE = 60_000;
const SOON = new Date(NOW.getTime() + ROUTING_REMINDER_LEAD_MS - MINUTE);
const LATER = new Date(NOW.getTime() + ROUTING_REMINDER_LEAD_MS + MINUTE);

class RecordingNotifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];
  fails = false;

  notify(notices: readonly StaffNotice[]): Promise<void> {
    if (this.fails) {
      return Promise.reject(new Error("cloche en panne"));
    }
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

function scene() {
  const columns = new InMemoryPlannedColumns();
  const notifier = new RecordingNotifier();
  const handler = new RemindUnroutedPlannedColumnsHandler(
    columns,
    new PlannedColumnRoutingReminder(notifier, new FixedStanding()),
    new FixedClock(NOW),
  );
  return { columns, notifier, handler };
}

async function seed(
  columns: InMemoryPlannedColumns,
  id: string,
  options: {
    readonly skus?: readonly string[];
    readonly convertsAt: Date | null;
    readonly routed?: boolean;
  },
): Promise<void> {
  const column = PlannedColumn.open(
    {
      id,
      buyerUserId: "user_1",
      companyId: "chalet",
      serviceDay: TODAY.plusDays(1),
      routing:
        options.routed === true
          ? {
              method: "pickup",
              deliveryAddress: null,
              pickupAddressId: "pt_labo",
              window: { start: "07:00", end: "09:00" },
            }
          : null,
    },
    TODAY,
  );
  column.replaceLines(
    (options.skus ?? ["CRO"]).map((sku) => PlannedLine.create(sku, 10)),
    { now: NOW, today: TODAY },
  );
  column.scheduleConversion(options.convertsAt);
  await columns.save(column, NOW);
}

describe("RemindUnroutedPlannedColumnsHandler — prévenir le staff avant le gel", () => {
  it("remplie sans mode ni heure, son gel dans les trois heures : la cloche sonne, une fois par gel", async () => {
    const { columns, notifier, handler } = scene();
    await seed(columns, "soon", { convertsAt: SOON });

    expect(await handler.execute()).toBe(1);
    expect(notifier.notices).toEqual([
      expect.objectContaining({
        kind: "recurring.planned_column_unrouted",
        subject: expect.stringContaining("sans mode ni heure") as string,
        body: expect.stringContaining("appelez le client") as string,
        link: "/comptes-clients/chalet",
        idempotencyKey: `notification:recurring.planned_column_unrouted:soon:${SOON.toISOString()}`,
        audience: "b2b_subscriptions:read",
      }),
    ]);
  });

  it("ni trop tôt, ni acheminée, ni vide, ni sans gel connu : rien ne sonne", async () => {
    const { columns, notifier, handler } = scene();
    await seed(columns, "later", { convertsAt: LATER });
    await seed(columns, "routed", { convertsAt: SOON, routed: true });
    await seed(columns, "empty", { skus: [], convertsAt: SOON });
    await seed(columns, "unknown", { convertsAt: null });

    expect(await handler.execute()).toBe(0);
    expect(notifier.notices).toEqual([]);
  });

  it("la cloche en panne : rien n'est compté, et le passage continue", async () => {
    const { columns, notifier, handler } = scene();
    notifier.fails = true;
    await seed(columns, "soon", { convertsAt: SOON });

    expect(await handler.execute()).toBe(0);
  });
});
