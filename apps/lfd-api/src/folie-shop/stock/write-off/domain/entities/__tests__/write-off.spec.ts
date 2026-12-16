import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { StockBinNotFoundError } from "../../../../location/domain/errors/location-errors.js";
import {
  DuplicateWriteOffLineError,
  EmptyWriteOffError,
  OwnWriteOffApprovalError,
  TransitWriteOffError,
  WriteOffDecidedError,
  WriteOffNoteMissingError,
  WriteOffRejectionReasonError,
} from "../../errors/write-off-errors.js";
import { WriteOff, type WriteOffDeclaration } from "../write-off.js";

const AT = new Date(0);
const warehouse = StockLocation.openWarehouse({ id: "w", name: "Entrepôt", binId: "w-gen" });
const online = StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse });
const transit = StockLocation.openTransit({ id: "t", name: "Transit", binId: "t-1" });

const declare = (over: Partial<WriteOffDeclaration> = {}) =>
  WriteOff.declare({
    ...{ id: "p", reference: "PER-2000-0001", location: warehouse, host: null },
    ...{ reason: "damaged" as const, note: null, needsApproval: true, by: "ana", at: AT },
    lines: [{ binId: "w-gen", sku: "TEE", quantity: 2 }],
    ...over,
  });

describe("WriteOff — déclarer", () => {
  it("sous le seuil, elle est écrite aussitôt ; au-dessus, elle attend", () => {
    expect(declare({ needsApproval: false }).toPersistence()).toMatchObject({
      status: "posted",
      postedAt: AT,
      approvedBy: null,
    });
    expect(declare().toPersistence()).toMatchObject({ status: "pending_approval", postedAt: null });
    expect(declare().lines[0]?.binCode).toBe("GENERAL");
  });

  it("l'en-ligne perd des pièces sur les adresses de son entrepôt", () => {
    expect(declare({ location: online, host: warehouse }).lines[0]?.binCode).toBe("GENERAL");
  });

  it("refuse le transit, une adresse d'ailleurs, et des lignes qui n'en sont pas", () => {
    const line = { binId: "w-gen", sku: "TEE", quantity: 1 };
    expect(() => declare({ location: transit })).toThrow(TransitWriteOffError);
    expect(() => declare({ lines: [{ ...line, binId: "t-1" }] })).toThrow(StockBinNotFoundError);
    expect(() => declare({ lines: [] })).toThrow(EmptyWriteOffError);
    expect(() => declare({ lines: [line, line] })).toThrow(DuplicateWriteOffLineError);
    expect(() => declare({ lines: [{ ...line, quantity: 0 }] })).toThrow(InvalidStockQuantityError);
  });

  it("« autre » s'explique ; ailleurs la note est facultative, et sans blancs", () => {
    expect(() => declare({ reason: "other" })).toThrow(WriteOffNoteMissingError);
    expect(() => declare({ reason: "other", note: "  " })).toThrow(WriteOffNoteMissingError);
    expect(() => declare({ note: "x".repeat(501) })).toThrow(WriteOffNoteMissingError);
    expect(declare({ reason: "other", note: " Inondation " }).toPersistence().note).toBe(
      "Inondation",
    );
    expect(declare({ note: " " }).toPersistence().note).toBeNull();
  });
});

describe("WriteOff — décider", () => {
  it("une autre personne l'approuve, une fois", () => {
    const writeOff = declare();
    expect(() => {
      writeOff.approve("ana", AT);
    }).toThrow(OwnWriteOffApprovalError);
    writeOff.approve("ben", AT);
    expect(writeOff.toPersistence()).toMatchObject({ status: "posted", approvedBy: "ben" });
    expect(() => {
      writeOff.approve("cléo", AT);
    }).toThrow(/déjà écrite/);
    expect(() => writeOff.reject("Non", "cléo", AT)).toThrow(WriteOffDecidedError);
  });

  it("se refuse avec un motif, et rien n'est écrit", () => {
    const writeOff = declare();
    expect(() => writeOff.reject(" ", "ben", AT)).toThrow(WriteOffRejectionReasonError);
    expect(writeOff.reject(" Retrouvées ", "ben", AT)).toBe("Retrouvées");
    expect(writeOff.toPersistence()).toMatchObject({ status: "rejected", postedAt: null });
    expect(() => {
      writeOff.approve("ben", AT);
    }).toThrow(/déjà refusée/);
  });
});
