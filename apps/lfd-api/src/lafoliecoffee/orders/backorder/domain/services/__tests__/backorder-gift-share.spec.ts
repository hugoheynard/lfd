import type { OrderGiftLine } from "../../../../domain/value-objects/gift-line.js";
import {
  originLine,
  originReplay,
} from "../../../application/__tests__/backorder-conversion-doubles.js";
import { backorderLinesOf } from "../../../application/backorder-placement.js";
import { BackorderLine } from "../../value-objects/backorder-line.js";
import { sharedRemainderOf } from "../backorder-gift-share.js";
import { backorderReplayOf } from "../backorder-replay.js";

/** Le reliquat de 2 cidres payés et 3 offerts, rangés à part (`plan-une-seule-bouteille.md`, § 3). */

const GIFT: OrderGiftLine = {
  offerId: "offer_1",
  sku: "CID",
  productName: "Cidre doux",
  vatRate: 20,
  quantity: 3,
  allergens: null,
  productId: null,
  categoryId: null,
  madeToOrder: null,
  value: { millicents: 667_000, ttcCents: 800 },
  apart: true,
};
const left = (sku: string, quantity: number) =>
  BackorderLine.of({ sku, quantity, saleUnit: "piece" });

it.each([
  [1, 0, 1],
  [3, 0, 3],
  [4, 1, 3],
  [5, 2, 3],
])("%i restent : %i payées, %i offertes", (quantity, paid, offered) => {
  const shared = sharedRemainderOf([left("PAI-001", 2), left("CID", quantity)], GIFT);
  expect(shared.offered).toBe(offered);
  expect(shared.paid.map((line) => [line.sku, line.quantity])).toEqual([
    ["PAI-001", 2],
    ...(paid === 0 ? [] : [["CID", paid]]),
  ]);
});

it("🔴 1 payée et 3 offertes : la payée se rechiffre, le cadeau garde sa valeur et son rangement", () => {
  const cider = originLine({ sku: "CID", productName: "Cidre doux", quantity: 2 });
  const origin = { ...originReplay({ lines: [cider] }), gift: GIFT };

  const replay = backorderReplayOf(origin, [left("CID", 4)]);

  expect(replay.lines.map((line) => [line.sku, line.quantity])).toEqual([["CID", 1]]);
  expect(replay.gift).toEqual(GIFT);
  expect(backorderLinesOf({ lines: [left("CID", 4)] }, origin.lines, GIFT)).toEqual([
    { sku: "CID", quantity: 1, saleUnit: "piece" },
  ]);
});

it("🔴 un reste tout offert n'a aucune ligne payée", () => {
  const replay = backorderReplayOf({ ...originReplay({ lines: [] }), gift: GIFT }, [
    left("CID", 2),
  ]);
  expect(replay.lines).toEqual([]);
  expect(replay.gift?.quantity).toBe(2);
  expect(backorderLinesOf({ lines: [left("CID", 2)] }, [], GIFT)).toEqual([]);
});
