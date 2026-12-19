import { Prisma } from "../../../../platform/database/client/client.js";
import {
  StoredSheetSettlementUnreadableError,
  sheetSettlementColumnOf,
  storedSheetSettlementOf,
} from "../sheet-settlement.column.js";

describe("sheet_settlement — le règlement figé au bon", () => {
  it("s'écrit et se relit à l'identique", () => {
    const settlement = { kind: "prepaid", label: "Prépayé Weezevent n° 8841" } as const;
    expect(storedSheetSettlementOf(sheetSettlementColumnOf(settlement))).toEqual(settlement);
  });

  it("l'absence s'écrit en NULL de base, pas en `null` JSON", () => {
    expect(sheetSettlementColumnOf(null)).toBe(Prisma.DbNull);
  });

  it("une commande figée avant la colonne se relit `null`, jamais devinée", () => {
    expect(storedSheetSettlementOf(null)).toBeNull();
  });

  it.each([[[]], ["À régler"], [{ kind: "cash", label: "x" }], [{ kind: "online" }]])(
    "refuse une forme hors du contrat (%j)",
    (value) => {
      expect(() => storedSheetSettlementOf(value)).toThrow(StoredSheetSettlementUnreadableError);
    },
  );
});
