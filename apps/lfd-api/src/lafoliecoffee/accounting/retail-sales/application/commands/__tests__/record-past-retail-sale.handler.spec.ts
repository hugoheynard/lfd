import {
  PastRetailSaleAfterStartError,
  PastRetailSaleAlreadyRecordedError,
  PastRetailSaleForProOrderError,
  PastRetailSaleNotDeducibleError,
  PastRetailSaleRefundPendingError,
  PastRetailSaleWithoutStartDateError,
} from "../../../domain/errors/past-retail-sale-errors.js";
import {
  RetailSaleOrderNotFoundError,
  SeveralRetailSaleIssuersError,
} from "../../../domain/errors/retail-sale-errors.js";
import {
  BREAD,
  PASTRY,
  soldScene,
} from "../../../domain/services/__tests__/retail-invoice.fixture.js";
import { pastWorld, type PastWorld } from "../../__tests__/past-retail-sale-world.js";
import { ACCOUNT, retailMoney } from "../../__tests__/retail-sale-doubles.js";

const refund = (refundId: string, amountCents: number, adjustment = false) => ({
  refundId,
  amountCents,
  adjustment,
  paymentAccount: ACCOUNT,
});

describe("RecordPastRetailSaleHandler", () => {
  it("enregistre la vente à sa vraie date, sous le verrou, et dit par qui", async () => {
    const w = pastWorld();
    expect((await w.recorder.record("ord_1")).outcome).toBe("not_a_sale");
    await w.recordPast();
    expect(w.lock.locked).toContain("ord_1");
    expect(w.sales.byOrder.get("ord_1")?.toState()).toMatchObject({
      settledOn: "2026-12-23",
      recordedByStaffId: "staff_1",
      legalEntityId: "le_1",
    });
    expect(w.journal.types()).toEqual(["order.retail_sale_recorded_by_hand"]);
    expect(w.delivered.reads).toBe(0);
  });

  it("le même clic renvoyé ne refait rien ; un clic neuf dit que c'est déjà fait", async () => {
    const w = pastWorld();
    await w.recordPast("k_1");
    await w.recordPast("k_1");
    await expect(w.recordPast("k_2")).rejects.toBeInstanceOf(PastRetailSaleAlreadyRecordedError);
    expect(w.sales.saves).toBe(1);
  });

  it("note les remboursements déjà passés, puis suit les suivants comme toute vente", async () => {
    const w = pastWorld({
      money: {
        chargedCents: 2_400,
        adjustmentRefundedCents: 300,
        refundedCents: 500,
        refunds: [refund("re_adj", 300, true), refund("re_part", 200)],
      },
    });
    await w.recordPast();
    expect(w.journal.types()).toEqual([
      "order.retail_sale_recorded_by_hand",
      "order.retail_sale_refunded",
    ]);
    w.money.money = retailMoney({
      chargedCents: 2_400,
      adjustmentRefundedCents: 300,
      refundedCents: 600,
      refunds: [refund("re_adj", 300, true), refund("re_part", 200), refund("re_late", 100)],
    });
    expect((await w.recorder.record("ord_1")).outcome).toBe("up_to_date");
    const sale = w.sales.byOrder.get("ord_1");
    expect(sale?.toState().absorbedRefundIds).toEqual(["re_adj"]);
    expect(sale?.movements.map((one) => one.refundId)).toEqual(["re_part", "re_late"]);
    expect(w.creditNotes.asked).toEqual(["ord_1", "ord_1"]);
  });

  it("déduit les montants par taux d'une commande qui ne les a pas figés", async () => {
    const { candidate, sale } = soldScene({ lines: [PASTRY] });
    const { amounts } = sale.toState();
    const w = pastWorld({
      candidate,
      money: { chargedCents: amounts.ttcCents },
      order: {
        orderRates: null,
        notes: [{ rank: 1, rates: null }],
        billing: {
          totalCents: amounts.ttcCents,
          vatShares: [{ rate: 10, amountCents: amounts.vatCents }],
          settledOn: "2026-10-05",
        },
      },
    });
    await w.recordPast();
    expect(w.sales.byOrder.get("ord_1")?.toState().amounts.rates).toEqual(amounts.rates);
  });

  it("refuse un pain dont la TVA du HT tombe un centime sous le payé", async () => {
    const { candidate } = soldScene({ lines: [BREAD] });
    const w = pastWorld({ candidate, order: { orderRates: null, notes: [] } });
    await expect(w.recordPast()).rejects.toBeInstanceOf(PastRetailSaleNotDeducibleError);
    expect(w.sales.saves).toBe(0);
  });

  it.each<[string, PastWorld, new (...args: never[]) => Error]>([
    ["sans date de départ", { startsOn: null }, PastRetailSaleWithoutStartDateError],
    ["d'après la date", { startsOn: "2026-10-04" }, PastRetailSaleAfterStartError],
    ["d'un pro", { order: { clientele: "pro" } }, PastRetailSaleForProOrderError],
    ["commande inconnue", { order: null }, RetailSaleOrderNotFoundError],
    ["deux sociétés", { entities: ["le_1", "le_2"] }, SeveralRetailSaleIssuersError],
    [
      "remboursement en cours",
      { money: { adjustmentPending: true } },
      PastRetailSaleRefundPendingError,
    ],
  ])("%s : refusée, sans rien écrire ni ranger", async (_label, given, refusal) => {
    const w = pastWorld(given);
    await expect(w.recordPast()).rejects.toBeInstanceOf(refusal);
    expect(w.sales.saves).toBe(0);
    expect(w.unrecorded.open.size).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });
});

describe("PastRetailSaleDesk", () => {
  it("offre le geste avec le jour de l'écriture, puis se tait une fois la vente faite", async () => {
    const w = pastWorld();
    expect(await w.seen()).toEqual({ refusal: null, entryDay: "2026-12-23" });
    expect(w.sales.saves).toBe(0);
    await w.recordPast();
    expect(await w.seen()).toBeNull();
  });

  it("dit la raison du geste, avec ses mots", async () => {
    const w = pastWorld({ startsOn: null });
    const seen = await w.seen();
    expect(seen?.entryDay).toBeNull();
    await expect(w.recordPast()).rejects.toThrow(seen?.refusal ?? "—");
  });

  it("se tait sur une commande de pro", async () => {
    expect(await pastWorld({ order: { clientele: "pro" } }).seen()).toBeNull();
  });
});
