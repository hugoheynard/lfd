import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { MemoryOrderInvoices } from "../../../../application/commands/__tests__/card-invoice-doubles.js";
import { MemoryInvoiceNoticeHolds } from "../../../../application/services/__tests__/invoice-notice-hold-doubles.js";
import { CardInvoicingReader } from "../../../../domain/ports/card-invoicing.reader.js";
import type { CardInvoiceCandidate } from "../../../../domain/services/card-invoicing.js";
import type { OneOffBuyer } from "../../../../manual-invoicing/domain/entities/one-off-buyer.js";
import { InvalidManualInvoicingReferenceError } from "../../../../manual-invoicing/domain/errors/manual-invoicing-reference-errors.js";
import { OneOffBuyerRepository } from "../../../../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { RetailSale } from "../../../domain/entities/retail-sale.js";
import {
  RetailInvoiceAlreadyIssuedError,
  RetailInvoiceForProOrderError,
  RetailInvoiceFullyRefundedError,
  RetailInvoiceMismatchError,
  RetailInvoiceWithoutSaleError,
} from "../../../domain/errors/retail-invoice-errors.js";
import {
  BREAD,
  PAID_AT,
  soldScene,
  type SoldScene,
} from "../../../domain/services/__tests__/retail-invoice.fixture.js";
import type { RetailOrder } from "../../../domain/services/retail-order.js";
import { issuance } from "../../__tests__/retail-invoice-world.js";
import {
  InMemoryRetailSales,
  RecordingCreditNotes,
  RecordingLock,
  retailOrder,
  StubRetailOrders,
} from "../../__tests__/retail-sale-doubles.js";
import { RetailInvoiceEligibility } from "../../services/retail-invoice-eligibility.js";
import { EstablishRetailInvoiceCommand } from "../establish-retail-invoice.command.js";
import { EstablishRetailInvoiceHandler } from "../establish-retail-invoice.handler.js";

const PAYLOAD = {
  name: "Camille Martin",
  addressLines: ["3 rue de Boigne", "73000 Chambéry"],
  countryCode: "FR",
};

class StoredBuyers extends OneOffBuyerRepository {
  readonly created: OneOffBuyer[] = [];
  create(buyer: OneOffBuyer): Promise<void> {
    this.created.push(buyer);
    return Promise.resolve();
  }
}

class FixedDelivery extends CardInvoicingReader {
  constructor(private readonly delivered: CardInvoiceCandidate) {
    super();
  }
  candidate(): Promise<CardInvoiceCandidate> {
    return Promise.resolve(this.delivered);
  }
}

async function world(
  given: {
    readonly order?: Partial<RetailOrder>;
    readonly scene?: SoldScene;
    readonly sale?: RetailSale | null;
  } = {},
) {
  const scene = given.scene ?? soldScene({ lines: [BREAD] });
  const issuing = issuance();
  const lock = new RecordingLock();
  const sales = new InMemoryRetailSales();
  if (given.sale !== null) {
    await sales.save(given.sale ?? scene.sale);
  }
  const buyers = new StoredBuyers();
  const holds = new MemoryInvoiceNoticeHolds();
  const creditNotes = new RecordingCreditNotes();
  const handler = new EstablishRetailInvoiceHandler(
    lock,
    new RetailInvoiceEligibility(
      new StubRetailOrders(retailOrder(given.order)),
      sales,
      new MemoryOrderInvoices(issuing.invoices),
    ),
    new FixedDelivery(scene.candidate),
    issuing.requests,
    buyers,
    holds,
    creditNotes,
    issuing.events,
    inMemoryIntents(),
    new FixedIdGenerator("ri"),
    issuing.clock,
    issuing.uow,
  );
  const establish = (key = "k_1", over: Partial<typeof PAYLOAD> & { email?: string } = {}) =>
    handler.execute(
      new EstablishRetailInvoiceCommand("ord_1", { ...PAYLOAD, ...over }, "staff_1", key),
    );
  return { ...issuing, lock, buyers, holds, creditNotes, establish };
}

type World = Awaited<ReturnType<typeof world>>;

/** Un refus ne laisse rien : ni numéro, ni acheteur, ni pièce, ni retenue. */
function expectNothingLeft(w: World): void {
  expect(w.numbering.taken).toEqual([]);
  expect(w.buyers.created).toEqual([]);
  expect(w.invoices.inserted).toEqual([]);
  expect(w.holds.rows.size).toBe(0);
}

describe("EstablishRetailInvoiceHandler", () => {
  it("émet aux montants de la vente, sous le verrou, e-mail retenu, avoirs rapprochés", async () => {
    const w = await world();
    const id = await w.establish("k_1", { email: "camille@test.fr" });

    const state = w.invoices.inserted[0]?.toState();
    expect(state).toMatchObject({
      id,
      buyerKind: "one_off_person",
      issuingApplication: "lafoliecoffee",
      paymentMeans: { code: "48" },
      prepayment: { amountCents: 2_100, roundingCents: 0 },
      vat: { taxableBaseCents: 1_990, vatCents: 110, totalCents: 2_100 },
      orders: [{ reference: "ORD-1", deliveryNoteNumbers: ["BL-1-1"], pretaxCents: 1_990 }],
    });
    expect(w.buyers.created.map((buyer) => buyer.toState())).toEqual([
      expect.objectContaining({
        id: state?.buyer.companyId,
        kind: "person",
        ledgerChoice: "retail",
        orderId: "ord_1",
        createdByStaffId: "staff_1",
      }),
    ]);
    expect(w.lock.locked).toEqual(["ord_1"]);
    expect(await w.holds.isUnsent(id)).toBe(true);
    expect(w.creditNotes.asked).toEqual(["ord_1"]);
    expect(w.events.traced.map((event) => event.journalFact())).toContainEqual({
      type: "order.retail_invoice_issued",
      subjectType: "order",
      subjectId: "ord_1",
      occurredAt: PAID_AT,
      payload: { subjectLabel: "ORD-1", invoice: { id, name: state?.number }, totalCents: 2_100 },
    });
  });

  it("le même clic rend la même facture ; un clic neuf est refusé et la nomme", async () => {
    const w = await world();
    const id = await w.establish("k_1");
    expect(await w.establish("k_1")).toBe(id);
    const again = w.establish("k_2");
    await expect(again).rejects.toBeInstanceOf(RetailInvoiceAlreadyIssuedError);
    await expect(again).rejects.toThrow(w.invoices.inserted[0]?.number ?? "—");
    expect(w.invoices.inserted).toHaveLength(1);
    expect(w.buyers.created).toHaveLength(1);
  });

  it.each([
    ["commande de pro", { order: { clientele: "pro" } }, RetailInvoiceForProOrderError],
    ["sans vente", { sale: null }, RetailInvoiceWithoutSaleError],
    [
      "le détail ne fait pas la vente",
      { sale: soldScene({ lines: [{ ...BREAD, quantity: 2 }] }).sale },
      RetailInvoiceMismatchError,
    ],
  ] as const)("refuse : %s, sans rien laisser", async (_name, given, refusal) => {
    const w = await world(given);
    await expect(w.establish()).rejects.toBeInstanceOf(refusal);
    expectNothingLeft(w);
  });

  it("refuse une vente entièrement remboursée", async () => {
    const { sale } = soldScene({ lines: [BREAD] });
    sale.followRefunds(
      [{ refundId: "re_1", amountCents: 2_100, adjustment: false, paymentAccount: "lfc-stripe" }],
      2_100,
      { nextId: () => "mv_1", at: PAID_AT },
    );
    const w = await world({ sale: RetailSale.fromState(sale.toState(), sale.movements) });
    await expect(w.establish()).rejects.toBeInstanceOf(RetailInvoiceFullyRefundedError);
    expectNothingLeft(w);
  });

  it.each([
    [{ name: "  " }],
    [{ addressLines: [] }],
    [{ countryCode: "France" }],
    [{ email: "camille" }],
  ])("refuse une saisie incomplète : %j", async (over) => {
    const w = await world();
    await expect(w.establish("k_1", over)).rejects.toBeInstanceOf(
      InvalidManualInvoicingReferenceError,
    );
    expectNothingLeft(w);
  });
});
