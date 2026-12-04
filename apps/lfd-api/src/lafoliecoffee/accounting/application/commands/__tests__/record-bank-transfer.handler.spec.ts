import {
  BankTransferAmountMismatchError,
  BankTransferOrderOutOfScopeError,
  InvoiceAlreadySettledByTransferError,
} from "../../../domain/errors/bank-transfer-errors.js";
import { OrderCollectionTransitionError } from "../../../domain/errors/collection-errors.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { NOW, world } from "./record-bank-transfer-world.js";

describe("RecordBankTransferHandler — « virement reçu » (V7)", () => {
  it("règle chaque bon des factures par l'agrégat, sous le verrou des bons pris d'abord", async () => {
    const { log, transfers, orders, record } = world();

    const transferId = await record();

    expect(transferId).toBe("vir_000001");
    expect(log).toEqual([
      "lock:o1",
      "lock:o2",
      "lock:o3",
      "transfer:record:vir_000001",
      "settlements:record:vir_000001:inv_1,inv_2",
    ]);
    expect(transfers.recorded).toHaveLength(1);
    for (const id of ["o1", "o2", "o3"]) {
      expect(orders.saved.get(id)?.toPersistence()).toMatchObject({
        state: "settled_by_transfer",
        bankTransferId: "vir_000001",
        settledByStaffId: "staff_compta",
      });
    }
  });

  it("journalise « virement reçu » sur le payeur, et scelle l'intention DANS la transaction", async () => {
    const { events, ledger, record } = world();

    await record();

    const payload: unknown = expect.objectContaining({
      amountCents: 15_455,
      receivedOn: "2026-11-18",
      invoices: ["FA-LFD-2026-000001", "FA-LFD-2026-000002"],
      legalEntity: { id: "le1", name: "La Folie Douce" },
    });
    expect(events.traced.map((event) => event.journalFact())).toEqual([
      expect.objectContaining({
        type: "bank_transfer.received",
        subjectType: "company",
        subjectId: "cmp_port",
        payload,
      }),
    ]);
    expect(ledger.resolutions).toEqual(["in tx"]);
  });

  it("rejouée avec la même clé : le même virement, un seul écrit, un seul fait", async () => {
    const { transfers, events, record } = world();

    const first = await record();
    const replay = await record();

    expect(replay).toBe(first);
    expect(transfers.recorded).toHaveLength(1);
    expect(events.traced).toHaveLength(1);
  });

  it("ressaisi avec une autre clé : refusé, la facture déjà réglée nommée", async () => {
    const { transfers, record } = world();
    await record();

    await expect(record({}, "cle-2")).rejects.toThrow(InvoiceAlreadySettledByTransferError);
    await expect(record({}, "cle-3")).rejects.toThrow(/FA-LFD-2026-000001/u);
    expect(transfers.recorded).toHaveLength(1);
  });

  it("un écart est refusé avant d'écrire quoi que ce soit, et l'intention est rendue", async () => {
    const { transfers, orders, record } = world();

    await expect(record({ amountCents: 15_000 })).rejects.toThrow(BankTransferAmountMismatchError);

    expect(transfers.recorded).toEqual([]);
    expect(orders.saved.get("o1")?.stateName).toBe("due");
    // La même clé, corrigée, réessaie.
    await expect(record({ amountCents: 15_455 })).resolves.toBe("vir_000002");
  });

  it("un bon déjà dans un lot refuse le virement entier", async () => {
    const { transfers, orders, record } = world();
    orders.saved.get("o3")?.batch("lot_1", 1, NOW);

    await expect(record()).rejects.toThrow(OrderCollectionTransitionError);
    expect(transfers.recorded).toEqual([]);
  });

  it("un bon hors de l'assiette d'encaissement est refusé en nommant sa facture", async () => {
    const { orders, record } = world();
    orders.saved.delete("o3");

    // Une seule tentative : les doubles en mémoire ne rejouent pas l'annulation.
    const refusal = await record().catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(BankTransferOrderOutOfScopeError);
    expect(String(refusal)).toMatch(/FA-LFD-2026-000002/u);
  });

  it("une entité inconnue est refusée", async () => {
    const { record } = world();

    await expect(record({}, "cle-1", "le_inconnue")).rejects.toThrow(LegalEntityNotFoundError);
  });

  it("tire l'identifiant UNE fois : le bloc et chaque bon citent le même virement", async () => {
    const { transfers, orders, record } = world();

    const transferId = await record();

    expect(transfers.recorded.map((transfer) => transfer.id)).toEqual([transferId]);
    const cited = new Set(
      ["o1", "o2", "o3"].map((id) => orders.saved.get(id)?.toPersistence().bankTransferId),
    );
    expect([...cited]).toEqual([transferId]);
  });

  it("enregistre au bloc une part par facture, dans l'ordre saisi, de son reste dû", async () => {
    const { transfers, record } = world();

    await record({ invoiceIds: ["inv_2", "inv_1"] });

    expect(transfers.recorded).toEqual([
      {
        id: "vir_000001",
        receivedInto: "le1",
        payerRef: "cmp_port",
        amountCents: 15_455,
        receivedOn: "2026-11-18",
        reference: "FA-LFD-2026-000001 FA-LFD-2026-000002",
        recordedAt: NOW,
        recordedBy: "staff_compta",
        parts: [
          { subject: { type: "invoice", id: "inv_2" }, amountCents: 3_455 },
          { subject: { type: "invoice", id: "inv_1" }, amountCents: 12_000 },
        ],
      },
    ]);
  });

  it("défense en profondeur : ce que la facturation accepte, le contrat du bloc l'accepte", async () => {
    const { transfers, record } = world();

    // La référence est nettoyée par le jugement de la facturation avant le bloc.
    await record({ reference: "  VIR CLIENT  " });

    const [recorded] = transfers.recorded;
    expect(recorded?.reference).toBe("VIR CLIENT");
    expect(recorded?.parts.reduce((sum, part) => sum + part.amountCents, 0)).toBe(
      recorded?.amountCents,
    );
  });

  it("un refus du bloc arrête le geste : aucun bon écrit, aucun fait, l'intention non scellée", async () => {
    const { transfers, orders, events, ledger, record } = world();
    transfers.refuseNext = new RangeError("refus du bloc");

    // Une seule tentative : les doubles en mémoire ne rejouent pas l'annulation.
    await expect(record()).rejects.toThrow("refus du bloc");

    expect(transfers.recorded).toEqual([]);
    expect(orders.saves).toBe(0);
    expect(events.traced).toEqual([]);
    expect(ledger.resolutions).toEqual([]);
  });
});
