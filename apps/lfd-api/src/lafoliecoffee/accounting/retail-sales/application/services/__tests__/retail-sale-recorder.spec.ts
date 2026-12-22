import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { RetailSaleOrderNotFoundError } from "../../../domain/errors/retail-sale-errors.js";
import type { RetailOrder, RetailOrderMoney } from "../../../domain/services/retail-order.js";
import {
  ACCOUNT,
  FixedEntities,
  InMemoryRetailSales,
  InMemoryStarts,
  InMemoryUnrecorded,
  RecordingCreditNotes,
  RecordingLock,
  retailMoney,
  retailOrder,
  StubRetailMoney,
  StubRetailOrders,
} from "../../__tests__/retail-sale-doubles.js";
import { RetailSaleRecorder } from "../retail-sale-recorder.js";

/** Comparées entre elles seulement : la passation, et la date de départ. */
const START = "2026-12-22";
const NEXT_DAY = "2026-12-23";

interface World {
  readonly order?: RetailOrder | null;
  readonly money?: RetailOrderMoney | Error;
  readonly startsOn?: string | null;
  readonly entities?: readonly string[];
}

function world(given: World = {}) {
  const lock = new RecordingLock();
  const orders = new StubRetailOrders(given.order === undefined ? retailOrder() : given.order);
  const money = new StubRetailMoney(given.money ?? retailMoney());
  const sales = new InMemoryRetailSales();
  const unrecorded = new InMemoryUnrecorded();
  const journal = new RecordingJournal();
  const creditNotes = new RecordingCreditNotes();
  const recorder = new RetailSaleRecorder(
    lock,
    orders,
    money,
    sales,
    new InMemoryStarts(given.startsOn === undefined ? START : given.startsOn),
    unrecorded,
    new FixedEntities(given.entities ?? ["le_1"]),
    journal,
    new FixedIdGenerator("rs"),
    new FixedClock(new Date(0)),
    new DirectUnitOfWork(),
    creditNotes,
  );
  return {
    creditNotes,
    lock,
    orders,
    money,
    sales,
    unrecorded,
    journal,
    record: () => recorder.record("ord_1"),
  };
}

const refund = (refundId: string, amountCents: number, adjustment = false) => ({
  refundId,
  amountCents,
  adjustment,
  paymentAccount: ACCOUNT,
});

describe("RetailSaleRecorder — enregistrer", () => {
  it("enregistre la vente sous le verrou de la commande, une fois", async () => {
    const w = world();
    expect(await w.record()).toEqual({ outcome: "recorded", message: null });
    expect(await w.record()).toEqual({ outcome: "up_to_date", message: null });
    expect(w.lock.locked).toEqual(["ord_1", "ord_1"]);
    expect(w.sales.saves).toBe(1);
    expect(w.sales.byOrder.get("ord_1")?.toState()).toMatchObject({
      legalEntityId: "le_1",
      settledOn: NEXT_DAY,
      paymentAccounts: [ACCOUNT],
    });
    expect(w.journal.types()).toEqual(["order.retail_sale_recorded"]);
  });

  it("lit la somme des bons remis quand le solde s'est lu sur eux", async () => {
    const half = [{ rate: 5.5, htCents: 995, vatCents: 55, ttcCents: 1_050 }];
    const w = world({
      order: retailOrder({
        orderRates: [{ rate: 5.5, htCents: 9_999, vatCents: 1, ttcCents: 10_000 }],
        notes: [
          { rank: 1, rates: half },
          { rank: 2, rates: half },
        ],
      }),
    });
    await w.record();
    expect(w.sales.byOrder.get("ord_1")?.toState().amounts.ttcCents).toBe(2_100);
  });

  it("absorbe un ajustement antérieur et note aussitôt un autre remboursement", async () => {
    const w = world({
      money: retailMoney({
        chargedCents: 2_400,
        adjustmentRefundedCents: 300,
        refundedCents: 500,
        refunds: [refund("re_adj", 300, true), refund("re_part", 200)],
      }),
    });
    expect((await w.record()).outcome).toBe("recorded");
    const sale = w.sales.byOrder.get("ord_1");
    expect(sale?.toState().absorbedRefundIds).toEqual(["re_adj"]);
    expect(sale?.movements.map((one) => one.refundId)).toEqual(["re_part"]);
    expect(w.journal.types()).toEqual(["order.retail_sale_recorded", "order.retail_sale_refunded"]);
  });

  it("suit un remboursement réussi puis annulé après la vente", async () => {
    const w = world();
    await w.record();
    w.money.money = retailMoney({ refundedCents: 500, refunds: [refund("re_1", 500)] });
    await w.record();
    w.money.money = retailMoney();
    await w.record();
    await w.record();
    const kinds = w.sales.byOrder.get("ord_1")?.movements.map((one) => one.kind);
    expect(kinds).toEqual(["refund", "cancellation"]);
    expect(w.journal.types().slice(1)).toEqual([
      "order.retail_sale_refunded",
      "order.retail_sale_refund_cancelled",
    ]);
  });
});

describe("RetailSaleRecorder — ce qui n'est pas une vente", () => {
  it("écarte une commande de pro sans verrou ni lecture d'argent", async () => {
    const w = world({ order: retailOrder({ clientele: "pro" }) });
    expect((await w.record()).outcome).toBe("not_a_sale");
    expect(w.lock.locked).toEqual([]);
    expect(w.money.reads).toBe(0);
  });

  it.each([
    ["annulée", { cancelled: true }, "not_a_sale"],
    ["à la caisse de la boutique", { regime: "shop_till" }, "not_a_sale"],
    ["par une application tierce", { regime: "third_party_app" }, "not_a_sale"],
    ["offerte", { regime: "offered" }, "not_a_sale"],
    ["pas encore payée", { regime: "due", paidAt: null }, "waiting"],
    ["pas encore soldée", { billing: null }, "waiting"],
    [
      "soldée à zéro",
      { billing: { totalCents: 0, vatShares: [], settledOn: NEXT_DAY } },
      "not_a_sale",
    ],
  ] as const)("une commande %s n'enregistre et ne range rien", async (_case, over, outcome) => {
    const w = world({ order: retailOrder(over) });
    expect((await w.record()).outcome).toBe(outcome);
    expect(w.sales.saves).toBe(0);
    expect(w.unrecorded.open.size).toBe(0);
  });

  it("écarte une commande d'avant la date de départ, ou remboursée en totalité", async () => {
    const early = world({ startsOn: NEXT_DAY });
    expect((await early.record()).outcome).toBe("not_a_sale");
    const refunded = world({
      money: retailMoney({ refundedCents: 2_100, refunds: [refund("re_all", 2_100)] }),
    });
    expect((await refunded.record()).outcome).toBe("not_a_sale");
    expect([early, refunded].map((w) => w.sales.saves + w.unrecorded.open.size)).toEqual([0, 0]);
  });
});

describe("RetailSaleRecorder — ce qui se range", () => {
  it.each([
    ["no_issuer", { entities: [] }],
    ["several_issuers", { entities: ["le_1", "le_2"] }],
    ["no_start_date", { startsOn: null }],
    ["refund_pending", { money: retailMoney({ adjustmentPending: true }) }],
    ["refund_pending", { money: retailMoney({ adjustmentStopped: true }) }],
    ["money_mismatch", { money: retailMoney({ chargedCents: 2_200 }) }],
    ["no_payment_account", { money: retailMoney({ paymentAccounts: [] }) }],
    ["no_rate_detail", { order: retailOrder({ orderRates: null }) }],
    [
      "no_rate_detail",
      {
        order: retailOrder({
          orderRates: [{ rate: 5.5, htCents: 1, vatCents: 1, ttcCents: 2_100 }],
        }),
      },
    ],
    [
      "total_mismatch",
      {
        order: retailOrder({
          orderRates: [{ rate: 5.5, htCents: 1_991, vatCents: 110, ttcCents: 2_101 }],
        }),
      },
    ],
    [
      "vat_mismatch",
      {
        order: retailOrder({
          orderRates: [{ rate: 5.5, htCents: 1_991, vatCents: 109, ttcCents: 2_100 }],
        }),
      },
    ],
  ] as const)("%s : rangée avec sa raison, jamais levée", async (reason, given) => {
    const w = world(given);
    expect((await w.record()).outcome).toBe("unrecorded");
    expect(w.unrecorded.open.get("ord_1")).toMatchObject({ reason, placedOn: START });
    expect(w.sales.saves).toBe(0);
  });

  it("journalise un refus une fois, et tait ce qui manque à la société", async () => {
    const mismatch = world({ money: retailMoney({ chargedCents: 2_200 }) });
    await mismatch.record();
    await mismatch.record();
    expect(mismatch.journal.types()).toEqual(["order.retail_sale_unrecorded"]);
    const unset = world({ startsOn: null });
    await unset.record();
    expect(unset.journal.types()).toEqual([]);
  });

  it("referme la ligne quand la vente s'enregistre enfin", async () => {
    const w = world({ money: retailMoney({ adjustmentPending: true }) });
    await w.record();
    w.money.money = retailMoney();
    expect((await w.record()).outcome).toBe("recorded");
    expect(w.unrecorded.open.size).toBe(0);
  });

  it("range un remboursement que la vente ne peut pas porter", async () => {
    const w = world();
    await w.record();
    w.money.money = retailMoney({ refundedCents: 3_000, refunds: [refund("re_big", 3_000)] });
    expect((await w.record()).outcome).toBe("unrecorded");
    expect(w.unrecorded.open.get("ord_1")?.reason).toBe("refund_exceeds_sale");
  });

  it("laisse remonter une panne, et une commande inconnue", async () => {
    await expect(world({ money: new Error("base injoignable") }).record()).rejects.toThrow(
      "base injoignable",
    );
    await expect(world({ order: null }).record()).rejects.toThrow(RetailSaleOrderNotFoundError);
  });
});

describe("RetailSaleRecorder — la facture déjà établie", () => {
  it("fait rapprocher ses avoirs à chaque mouvement neuf, et jamais sinon", async () => {
    const w = world();
    await w.record();
    expect(w.creditNotes.asked).toEqual([]);
    w.money.money = retailMoney({ refundedCents: 500, refunds: [refund("re_1", 500)] });
    await w.record();
    await w.record();
    expect(w.creditNotes.asked).toEqual(["ord_1"]);
  });
});
