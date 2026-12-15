import {
  StockBalanceChecks,
  type StockBalanceReport,
} from "../../domain/ports/stock-balance-checks.js";
import { StockValueChecks, type ValueDiscrepancy } from "../../domain/ports/stock-value-checks.js";
import { CheckStockBalancesHandler } from "../check-stock-balances.js";
import { CheckStockValueHandler } from "../check-stock-value.js";

class FixedBalanceChecks extends StockBalanceChecks {
  constructor(private readonly report: StockBalanceReport) {
    super();
  }

  discrepancies(): Promise<StockBalanceReport> {
    return Promise.resolve(this.report);
  }
}

class FixedValueChecks extends StockValueChecks {
  constructor(private readonly found: readonly ValueDiscrepancy[]) {
    super();
  }

  discrepancies(): Promise<readonly ValueDiscrepancy[]> {
    return Promise.resolve(this.found);
  }
}

describe("Les vérifications du stock", () => {
  it("rendent les écarts que le registre trouve, tels quels", async () => {
    const report: StockBalanceReport = {
      levels: [
        { locationId: "w", binId: "b", itemRef: "SKU", lotRef: "NONE", expected: 3, recorded: 2 },
      ],
      allocations: [],
      allocationsAgainstLevels: [],
    };
    await expect(
      new CheckStockBalancesHandler(new FixedBalanceChecks(report)).execute(),
    ).resolves.toBe(report);

    const values: readonly ValueDiscrepancy[] = [
      {
        itemRef: "SKU",
        expectedQuantity: 1,
        recordedQuantity: 1,
        expectedValueMillicents: 10n,
        recordedValueMillicents: 9n,
      },
    ];
    await expect(new CheckStockValueHandler(new FixedValueChecks(values)).execute()).resolves.toBe(
      values,
    );
  });
});
