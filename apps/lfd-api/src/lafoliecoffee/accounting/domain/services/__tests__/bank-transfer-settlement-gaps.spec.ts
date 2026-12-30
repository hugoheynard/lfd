import {
  recordedTransferGaps,
  settlementGaps,
  standaloneInvoiceGaps,
  unsettledOrderGaps,
} from "../bank-transfer-consistency.js";

const SETTLEMENT = { invoiceId: "inv_1", transferId: "vir_1" };
const INVOICE = {
  invoiceId: "inv_1",
  number: "FA-1",
  standalone: false,
  orders: [
    { orderId: "o1", settledByTransferId: "vir_1" },
    { orderId: "o2", settledByTransferId: "vir_1" },
  ],
};

describe("le contrôle de cohérence du virement reçu — côté registre de la facture", () => {
  it("un règlement dont tous les bons citent le virement : aucun écart", () => {
    expect(settlementGaps([SETTLEMENT], [INVOICE])).toEqual([]);
  });

  it("un bon non réglé : l'écart nomme la facture et le bon", () => {
    expect(
      settlementGaps(
        [SETTLEMENT],
        [
          {
            ...INVOICE,
            orders: [
              { orderId: "o1", settledByTransferId: "vir_1" },
              { orderId: "o2", settledByTransferId: null },
            ],
          },
        ],
      ),
    ).toEqual([
      {
        kind: "settlement_without_orders",
        transferId: "vir_1",
        invoiceId: "inv_1",
        invoiceNumber: "FA-1",
        orderId: "o2",
      },
    ]);
  });

  it("un bon réglé par un autre virement", () => {
    expect(
      settlementGaps([{ ...SETTLEMENT, transferId: "vir_2" }], [INVOICE]).map((gap) => gap.orderId),
    ).toEqual(["o1"]);
  });

  it("une facture sans bon, ou inconnue de la facturation : un écart sans bon", () => {
    expect(settlementGaps([SETTLEMENT], [{ ...INVOICE, orders: [] }])).toEqual([
      {
        kind: "settlement_without_orders",
        transferId: "vir_1",
        invoiceId: "inv_1",
        invoiceNumber: "FA-1",
        orderId: null,
      },
    ]);
    expect(settlementGaps([SETTLEMENT], [])[0]).toMatchObject({
      invoiceNumber: null,
      orderId: null,
    });
  });
});

describe("le contrôle de cohérence du virement reçu — des bons vers le registre", () => {
  const ORDER = {
    orderId: "o1",
    bankTransferId: "vir_1",
    invoiceId: "inv_1",
    invoiceNumber: "FA-1",
  };

  it("la facture du bon est au registre sous le même virement : aucun écart", () => {
    expect(unsettledOrderGaps([ORDER], [SETTLEMENT])).toEqual([]);
  });

  it("absente du registre, ou sous un autre virement : l'écart nomme le bon", () => {
    const expected = {
      kind: "orders_without_settlement",
      transferId: "vir_1",
      invoiceId: "inv_1",
      invoiceNumber: "FA-1",
      orderId: "o1",
    };
    expect(unsettledOrderGaps([ORDER], [])).toEqual([expected]);
    expect(unsettledOrderGaps([ORDER], [{ ...SETTLEMENT, transferId: "vir_2" }])).toEqual([
      expected,
    ]);
  });

  it("un bon sans facture relève de `order_without_invoice`, pas d'ici", () => {
    expect(unsettledOrderGaps([{ ...ORDER, invoiceId: null, invoiceNumber: null }], [])).toEqual(
      [],
    );
  });
});

describe("le contrôle de cohérence du virement reçu — une facture libre", () => {
  const FREE = { ...INVOICE, orders: [], standalone: true };
  const OTHER = { ...SETTLEMENT, transferId: "vir_2" };

  it("n'a pas de bon, et ce n'est pas un écart", () => {
    expect(settlementGaps([SETTLEMENT], [FREE])).toEqual([]);
    expect(
      recordedTransferGaps(
        [{ transferId: "vir_1", invoiceIds: ["inv_1"], otherSubjects: [] }],
        [FREE],
      ),
    ).toEqual([]);
    expect(standaloneInvoiceGaps([FREE], [SETTLEMENT], [SETTLEMENT])).toEqual([]);
  });

  it.each([
    ["absente du registre", [SETTLEMENT], [], "standalone_without_settlement"],
    ["au registre sous un autre virement", [SETTLEMENT], [OTHER], "standalone_without_settlement"],
    ["sans argent reçu", [], [SETTLEMENT], "standalone_without_allocation"],
  ])("%s : un écart la nomme", (_case, allocations, settlements, kind) => {
    expect(standaloneInvoiceGaps([FREE], allocations, settlements)).toEqual([
      {
        kind,
        transferId: "vir_1",
        invoiceId: "inv_1",
        invoiceNumber: "FA-1",
        orderId: null,
      },
    ]);
  });

  it("ne juge pas une facture de bons", () => {
    expect(standaloneInvoiceGaps([INVOICE], [SETTLEMENT], [])).toEqual([]);
  });

  it("réglée par virement mais encore prélevable : un écart le crie", () => {
    const awaiting = { ...FREE, collection: { settledByTransferId: null } };
    const out = { ...FREE, collection: { settledByTransferId: "vir_1" } };

    expect(
      standaloneInvoiceGaps([awaiting], [SETTLEMENT], [SETTLEMENT]).map(({ kind }) => kind),
    ).toEqual(["standalone_still_collectable"]);
    expect(standaloneInvoiceGaps([out], [SETTLEMENT], [SETTLEMENT])).toEqual([]);
  });
});
