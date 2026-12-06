import { instantToLocal } from "@lfd/contracts";

import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  FixedCompanyNames,
  FixedUnroutedColumns,
} from "../../__tests__/planned-recovery-doubles.js";
import { ListUnroutedPlannedColumnsHandler } from "../list-unrouted-planned-columns.handler.js";

// Les jours ne sont que des données rendues : seul le lecteur les compare.
const NOW = new Date("2026-12-07T23:30:00.000Z");
const COLUMN = {
  columnId: "col_1",
  companyId: "cmp_1",
  buyerUserId: "user_1",
  serviceDay: "2026-12-09",
  lines: [{ sku: "BAG-1", quantity: 3 }],
};

describe("ListUnroutedPlannedColumnsHandler — les commandes planifiées à reprendre", () => {
  it("demande au planificateur à partir du jour de Paris, et nomme les sociétés en une lecture", async () => {
    const columns = new FixedUnroutedColumns([
      COLUMN,
      { ...COLUMN, columnId: "col_2" },
      { ...COLUMN, columnId: "col_3", companyId: "cmp_gone" },
    ]);
    const names = new FixedCompanyNames(new Map([["cmp_1", "Boulangerie Alpha"]]));

    const view = await new ListUnroutedPlannedColumnsHandler(
      columns,
      names,
      new FixedClock(NOW),
    ).execute();

    // 23 h 30 UTC un 7 décembre, c'est déjà le 8 à Paris.
    expect(columns.asked).toEqual([instantToLocal(NOW).day]);
    expect(columns.asked).toEqual(["2026-12-08"]);
    expect(names.asked).toEqual([["cmp_1", "cmp_gone"]]);
    expect(view.map((row) => [row.columnId, row.companyName])).toEqual([
      ["col_1", "Boulangerie Alpha"],
      ["col_2", "Boulangerie Alpha"],
      ["col_3", null],
    ]);
    expect(view[0]).toEqual({ ...COLUMN, companyName: "Boulangerie Alpha" });
  });
});
