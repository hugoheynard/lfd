import { StockValue } from "../../../ledger/domain/entities/stock-value.js";
import type { SourceMovement } from "../../../ledger/domain/ports/source-movements.reader.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { WriteOff } from "../../domain/entities/write-off.js";
import type { WriteOffDetail } from "../../domain/ports/write-off.reader.js";
import { writeOffValueView } from "../write-off-value-view.js";

/** Dix pièces pour dix euros : une pièce vaut 100 000 millicentimes au coût moyen. */
const values = new Map([
  [
    "TEE",
    StockValue.rehydrate({
      ...{ itemRef: "TEE", quantity: 10, valueMillicents: 1_000_000n },
      lastAverageMillicents: null,
    }),
  ],
]);

function detail(decision: "pending" | "posted" | "rejected"): WriteOffDetail {
  const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
  warehouse.addBin("w-a1", "A-1");
  const writeOff = WriteOff.declare({
    ...{ id: "p", reference: "PER-2000-0001", location: warehouse, host: null, note: null },
    ...{ reason: "damaged", needsApproval: decision !== "posted", by: "ana", at: new Date(0) },
    lines: [
      { binId: "w-gen", sku: "TEE", quantity: 2 },
      { binId: "w-a1", sku: "TEE", quantity: 1 },
    ],
  });
  if (decision === "rejected") {
    writeOff.reject("Retrouvées", "ben", new Date(0));
  }
  const location = { id: "w", name: "Entrepôt", kind: "warehouse" } as const;
  return { ...writeOff.toPersistence(), location };
}

const leg = (binId: string, valueMillicents: bigint, itemRef = "TEE"): SourceMovement => ({
  ...{ locationId: "w", binId, itemRef, reason: "write_off", delta: -1 },
  valueMillicents,
});

describe("writeOffValueView — ce qu'une perte vaut", () => {
  it("en attente, chaque ligne se pèse au coût moyen du moment, positive", () => {
    const view = writeOffValueView(detail("pending"), values, []);
    expect(view.lines.map((line) => line.valueMillicents)).toEqual([200_000n, 100_000n]);
    expect(view.totalMillicents).toBe(300_000n);
  });

  it("refusée, rien n'a été écrit : elle se pèse encore au coût moyen", () => {
    const view = writeOffValueView(detail("rejected"), values, []);
    expect(view.totalMillicents).toBe(300_000n);
  });

  it("écrite, c'est le registre qui parle : ses sorties, retournées en valeur positive", () => {
    // Les sorties valent 190 000 et 95 000, et non le coût moyen d'aujourd'hui.
    const legs = [leg("w-gen", -190_000n), leg("w-a1", -95_000n), leg("w-a1", -1n, "CAP")];
    const view = writeOffValueView(detail("posted"), values, legs);
    expect(view.lines.map((line) => line.valueMillicents)).toEqual([190_000n, 95_000n]);
    expect(view.totalMillicents).toBe(285_000n);
  });

  it("écrite sans jambe au registre, elle ne vaut rien : on ne recalcule pas", () => {
    expect(writeOffValueView(detail("posted"), values, []).totalMillicents).toBe(0n);
  });
});
