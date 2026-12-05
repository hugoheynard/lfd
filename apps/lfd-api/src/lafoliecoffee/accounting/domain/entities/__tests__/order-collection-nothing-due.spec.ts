import { OrderCollectionTransitionError } from "../../errors/collection-errors.js";
import {
  CollectionAmountNotPositiveError,
  NothingDueOrderError,
} from "../../errors/nothing-due-errors.js";
import { OrderCollection, type OrderCollectionStateName } from "../order-collection.js";

/**
 * Le bon qui n'a RIEN À RÉGLER (`plan-commandes-a-zero-et-offertes.md`,
 * § 2.1) : une seule voie mène à un montant nul — `nothingDue()` ou
 * `becomeNothingDue()` —, et l'état est terminal. Les instants ne sont que
 * recopiés.
 */

const AT = new Date("2026-10-23T09:00:00.000Z");
const LATER = new Date("2026-10-23T10:00:00.000Z");
const STAMP = { at: LATER, staffId: "staff_1" };

function inState(state: OrderCollectionStateName): OrderCollection {
  const engaged = state === "batched" || state === "collected" || state === "returned";
  return OrderCollection.rehydrate({
    orderId: "o1",
    state,
    batchId: engaged ? "lot_1" : null,
    lineRank: engaged ? 1 : null,
    exclusionReason: state === "excluded" ? "no_mandate" : null,
    amountCents: state === "nothing_due" ? 0 : 1_000,
    settledNote: state === "settled_otherwise" ? "chèque" : null,
    settledByStaffId: state === "settled_otherwise" ? "staff_1" : null,
    bankTransferId: state === "settled_by_transfer" ? "vir_1" : null,
    updatedAt: AT,
  });
}

describe("OrderCollection — le montant est positif hors de « rien à régler »", () => {
  it.each([0, -1])("due(%i) est refusé", (amount) => {
    expect(() => OrderCollection.due("o1", amount, AT)).toThrow(CollectionAmountNotPositiveError);
  });

  it("closedAtCancellation(0) est refusé", () => {
    expect(() => OrderCollection.closedAtCancellation("o1", 0, AT)).toThrow(
      CollectionAmountNotPositiveError,
    );
  });

  it("revalue(0) est refusé : un total ramené à zéro passe par becomeNothingDue", () => {
    expect(() => inState("due").revalue(0, LATER)).toThrow(CollectionAmountNotPositiveError);
  });

  it("alignOnSettlement(0) sur une ligne ouverte est refusé", () => {
    expect(() => inState("excluded").alignOnSettlement(0, LATER)).toThrow(
      CollectionAmountNotPositiveError,
    );
  });
});

describe("OrderCollection.nothingDue", () => {
  it("naît terminale, à 0, sans lot, sans raison", () => {
    expect(OrderCollection.nothingDue("o1", AT).toPersistence()).toEqual({
      orderId: "o1",
      state: "nothing_due",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      amountCents: 0,
      settledNote: null,
      settledByStaffId: null,
      bankTransferId: null,
      updatedAt: AT,
    });
  });
});

describe("OrderCollection.becomeNothingDue", () => {
  it.each<OrderCollectionStateName>(["due", "excluded"])(
    "une ligne %s passe à « rien à régler », montant 0, raison effacée",
    (state) => {
      const collection = inState(state);

      expect(collection.becomeNothingDue(LATER)).toBe(true);

      expect(collection.toPersistence()).toMatchObject({
        state: "nothing_due",
        amountCents: 0,
        exclusionReason: null,
        batchId: null,
        lineRank: null,
        updatedAt: LATER,
      });
    },
  );

  it("une ligne rendue `due` par l'annulation de son lot passe aussi", () => {
    const collection = inState("batched");
    collection.release(AT);

    expect(collection.becomeNothingDue(LATER)).toBe(true);
    expect(collection.stateName).toBe("nothing_due");
  });

  it("une ligne déjà « rien à régler » ne change pas", () => {
    const collection = inState("nothing_due");

    expect(collection.becomeNothingDue(LATER)).toBe(false);
    expect(collection.toPersistence().updatedAt).toBe(AT);
  });

  it.each<OrderCollectionStateName>([
    "batched",
    "collected",
    "returned",
    "written_off",
    "settled_otherwise",
    "settled_by_transfer",
    "cancelled",
  ])("une ligne %s (engagée ou close) la refuse", (state) => {
    expect(() => inState(state).becomeNothingDue(LATER)).toThrow(OrderCollectionTransitionError);
  });
});

describe("« rien à régler » est terminal", () => {
  const gestures: readonly [string, (collection: OrderCollection) => unknown][] = [
    ["entrer dans un lot", (c) => c.batch("lot_1", 1, LATER)],
    ["être écartée", (c) => c.exclude("no_mandate", LATER)],
    ["changer de montant", (c) => c.revalue(1_000, LATER)],
    ["être fermée par l'annulation", (c) => c.close(LATER)],
    ["être réglée autrement", (c) => c.settleOtherwise("chèque", STAMP)],
    ["être réglée par virement", (c) => c.settleByTransfer("vir_1", STAMP)],
    ["recevoir un solde positif", (c) => c.alignOnSettlement(500, LATER)],
  ];

  it.each(gestures)("refuse de %s, en nommant le cas", (_gesture, act) => {
    const collection = inState("nothing_due");

    expect(() => act(collection)).toThrow(NothingDueOrderError);
    expect(() => act(collection)).toThrow(/n'a rien à régler/);
    expect(collection.stateName).toBe("nothing_due");
  });

  it("un solde à zéro ne la change pas", () => {
    expect(inState("nothing_due").alignOnSettlement(0, LATER)).toBe(false);
  });
});
