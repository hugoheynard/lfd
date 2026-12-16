import type { StockFlow } from "../../../../channels/stock-valuation.reader.js";
import type { StockMovementReason } from "../../../../ledger/domain/movement-reasons.js";
import type { LedgerSum } from "../../ports/ledger-sums.reader.js";
import { salesCosts } from "../sales-costs.js";
import { stockValuation } from "../stock-flow.js";

const moved = (
  sku: string,
  reason: StockMovementReason,
  pieces: number,
  valueMillicents: bigint,
): LedgerSum => ({ sku, reason, pieces, valueMillicents, entering: pieces > 0 });

/** Un mois où chaque rubrique bouge, à des valeurs qui ne tombent pas juste. */
const SUMS = {
  opening: [{ sku: "TEE", pieces: 10, valueMillicents: 1_000_001n }],
  movements: [
    moved("TEE", "receipt", 3, 333_334n),
    moved("TEE", "count_adjust", 1, 102_565n),
    moved("TEE", "count_adjust", -2, -205_129n),
    moved("TEE", "write_off", -1, -102_564n),
    moved("TEE", "sale", -4, -410_257n),
    moved("TEE", "shop_sales", -1, -102_563n),
    moved("TEE", "revaluation", 0, 777n),
    moved("TEE", "transfer_out", -2, -205_128n),
    moved("TEE", "transfer_out", 2, 205_128n),
    moved("CAP", "receipt_damaged", 5, 17n),
    moved("CAP", "supplier_return", -5, -17n),
  ],
};

const expectIdentity = (flow: StockFlow) => {
  const { opening, entries, exits, losses, closing } = flow;
  expect(
    opening.valueMillicents +
      entries.valueMillicents +
      exits.valueMillicents +
      losses.valueMillicents +
      flow.revaluationsMillicents,
  ).toBe(closing.valueMillicents);
  expect(opening.pieces + entries.pieces + exits.pieces + losses.pieces).toBe(closing.pieces);
  expect(flow.variationMillicents).toBe(closing.valueMillicents - opening.valueMillicents);
};

describe("stockValuation", () => {
  it("ouverture + mouvements = clôture au millicentime, en tout et par article", () => {
    const { totals, items } = stockValuation(SUMS, []);
    for (const flow of [totals, ...items]) {
      expectIdentity(flow);
    }
    expect(items.map(({ sku }) => sku)).toEqual(["CAP", "TEE"]);
    expect(totals.closing).toEqual({ pieces: 6, valueMillicents: 616_164n });
  });

  it("sépare un inventaire en plus, une entrée, d'un inventaire en moins, une perte", () => {
    const [, tee] = stockValuation(SUMS, []).items;
    expect(tee?.entries).toEqual({ pieces: 4, valueMillicents: 435_899n });
    expect(tee?.losses).toEqual({ pieces: -3, valueMillicents: -307_693n });
    expect(tee?.exits).toEqual({ pieces: -5, valueMillicents: -512_820n });
    expect(tee?.revaluationsMillicents).toBe(777n);
  });

  it("un assemblage n'est ni une vente ni une perte : il sort et entre pour la même valeur", () => {
    const sums = {
      opening: SUMS.opening,
      movements: [
        moved("TEE", "kit_assembly", -4, -400_000n),
        moved("CAP", "kit_assembly", -1, -7n),
        moved("BOX", "kit_assembly", 2, 400_007n),
      ],
    };
    const { totals, items } = stockValuation(
      { ...sums, opening: [...sums.opening, { sku: "CAP", pieces: 1, valueMillicents: 7n }] },
      [],
    );
    for (const flow of [totals, ...items]) {
      expectIdentity(flow);
      expect(flow.losses).toEqual({ pieces: 0, valueMillicents: 0n });
    }
    expect(totals.variationMillicents).toBe(0n);
    expect(totals.entries.valueMillicents).toBe(-totals.exits.valueMillicents);
    expect(salesCosts(sums.movements)).toEqual([]);
  });

  it("un écart de coût n'entre pas au stock, et garde son total même sans article", () => {
    const { totals, items } = stockValuation(SUMS, [
      { sku: "TEE", amountMillicents: 40n },
      { sku: "MUG", amountMillicents: -15n },
      { sku: null, amountMillicents: 100n },
    ]);
    expectIdentity(totals);
    expect(totals.costVariancesMillicents).toBe(125n);
    expect(items.map(({ sku, costVariancesMillicents }) => [sku, costVariancesMillicents])).toEqual(
      [
        ["CAP", 0n],
        ["MUG", -15n],
        ["TEE", 40n],
      ],
    );
  });
});

describe("salesCosts", () => {
  it("le coût des seules ventes, en positif, en ligne et en boutique", () => {
    expect(salesCosts(SUMS.movements)).toEqual([
      {
        sku: "TEE",
        online: { pieces: 4, costMillicents: 410_257n },
        shops: { pieces: 1, costMillicents: 102_563n },
        total: { pieces: 5, costMillicents: 512_820n },
      },
    ]);
  });
});
