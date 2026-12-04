import { InvoiceAlreadySettledByTransferError } from "../../../domain/errors/bank-transfer-errors.js";
import { world } from "./record-bank-transfer-world.js";

/**
 * Le registre du bloc `invoicing` dans « virement reçu » : le bloc range le
 * règlement de chaque facture dans la même transaction, et son refus arrête
 * le geste avec les mots de la facturation.
 */
describe("RecordBankTransferHandler — le règlement rangé au bloc `invoicing`", () => {
  it("range chaque facture citée sous l'identifiant du virement, après les bons", async () => {
    const { settlements, record } = world();

    const transferId = await record({ invoiceIds: ["inv_2", "inv_1"] });

    expect([...settlements.settled]).toEqual([
      ["inv_2", transferId],
      ["inv_1", transferId],
    ]);
  });

  it("le registre porte déjà la facture : refus qui la nomme, intention non scellée", async () => {
    const { settlements, transfers, events, ledger, record } = world();
    settlements.settled.set("inv_2", "vir_ancien");

    // Une seule tentative : les doubles en mémoire ne rejouent pas l'annulation.
    const refusal = await record().catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(InvoiceAlreadySettledByTransferError);
    expect(String(refusal)).toMatch(/FA-LFD-2026-000002/u);
    expect(settlements.settled.get("inv_1")).toBeUndefined();
    expect(transfers.recorded).toHaveLength(1);
    expect(events.traced).toEqual([]);
    expect(ledger.resolutions).toEqual([]);
  });
});
