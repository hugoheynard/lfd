import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { IsoDate } from "../../../../basket/domain/value-objects/iso-date.js";
import { PlannedColumn } from "../../../domain/entities/planned-column.js";
import {
  PlannedColumnDayMismatchError,
  PlannedColumnNotFoundForRecoveryError,
  PlannedColumnNotRecoverableError,
} from "../../../domain/errors/planned-column-recovery-errors.js";
import { PlannedLine } from "../../../domain/value-objects/planned-line.js";
import { InMemoryPlannedColumns } from "../../__tests__/planner-doubles.js";
import { RepositoryPlannedColumnRecovery } from "../planned-column-recovery.js";

// Les jours ne sont comparés qu'entre eux : la reprise ne juge pas l'horloge.
const TODAY = IsoDate.fromString("2026-12-01");
const DAY = TODAY.plusDays(2);
const NOW = new Date("2026-12-01T12:05:00.000Z");

/** Une colonne manquée sans mode ni heure, écrite une fois (version 1). */
async function seedMissed(columns: InMemoryPlannedColumns): Promise<void> {
  const column = PlannedColumn.open(
    { id: "col_1", buyerUserId: "user_1", companyId: "company_1", serviceDay: DAY, routing: null },
    TODAY,
  );
  column.replaceLines([PlannedLine.create("BAG-1", 3)], { now: NOW, today: TODAY });
  column.markMissed();
  await columns.save(column, NOW);
}

function recoveryOver(columns: InMemoryPlannedColumns): RepositoryPlannedColumnRecovery {
  return new RepositoryPlannedColumnRecovery(columns, new FixedClock(NOW));
}

const REQUEST = {
  companyId: "company_1",
  columnId: "col_1",
  orderId: "order_1",
  serviceDay: DAY.value,
};

describe("RepositoryPlannedColumnRecovery — la colonne soldée par la commande de l'équipe", () => {
  it("charge la colonne murée, la passe commandée, et l'écrit à la version lue", async () => {
    const columns = new InMemoryPlannedColumns();
    await seedMissed(columns);

    await recoveryOver(columns).recover(REQUEST);

    expect(columns.rows.get("col_1")?.snapshot()).toMatchObject({
      status: "placed",
      orderId: "order_1",
      refusal: null,
      version: 2,
    });
  });

  it("la colonne d'une autre société ne se reprend pas, et ne s'écrit pas", async () => {
    const columns = new InMemoryPlannedColumns();
    await seedMissed(columns);
    const saves = columns.saves;

    await expect(
      recoveryOver(columns).recover({ ...REQUEST, companyId: "company_2" }),
    ).rejects.toBeInstanceOf(PlannedColumnNotFoundForRecoveryError);
    expect(columns.saves).toBe(saves);
    expect(columns.rows.get("col_1")?.snapshot().status).toBe("missed");
  });

  it("une commande d'un autre jour est refusée par la colonne", async () => {
    const columns = new InMemoryPlannedColumns();
    await seedMissed(columns);

    await expect(
      recoveryOver(columns).recover({ ...REQUEST, serviceDay: DAY.plusDays(1).value }),
    ).rejects.toBeInstanceOf(PlannedColumnDayMismatchError);
  });

  it("une colonne écrite entre la lecture et l'écriture se dit non reprenable", async () => {
    const columns = new InMemoryPlannedColumns();
    await seedMissed(columns);
    // Une écriture concurrente : la version rangée avance sous la lecture.
    columns.versions.set("col_1", 7);

    await expect(recoveryOver(columns).recover(REQUEST)).rejects.toBeInstanceOf(
      PlannedColumnNotRecoverableError,
    );
  });

  it("une seconde reprise est refusée", async () => {
    const columns = new InMemoryPlannedColumns();
    await seedMissed(columns);
    await recoveryOver(columns).recover(REQUEST);

    await expect(
      recoveryOver(columns).recover({ ...REQUEST, orderId: "order_2" }),
    ).rejects.toBeInstanceOf(PlannedColumnNotRecoverableError);
  });
});
