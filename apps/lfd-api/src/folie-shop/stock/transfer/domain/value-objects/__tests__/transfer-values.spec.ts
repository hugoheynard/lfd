import { InvalidTransferDayError } from "../../errors/transfer-errors.js";
import { transferDay, transferReference } from "../transfer-values.js";

describe("transferReference", () => {
  it("numérote sur quatre chiffres au moins, sans jamais tronquer au-delà", () => {
    expect(transferReference(2000, 1)).toBe("TR-2000-0001");
    expect(transferReference(2000, 9999)).toBe("TR-2000-9999");
    // Le dix-millième garde tous ses chiffres : deux numéros ne se confondent pas.
    expect(transferReference(2000, 10000)).toBe("TR-2000-10000");
  });

  it("une année neuve repart de son premier numéro, sans rien partager avec la précédente", () => {
    expect(transferReference(2001, 1)).not.toBe(transferReference(2000, 1));
  });
});

describe("transferDay", () => {
  it("rend le jour sans ses blancs", () => {
    expect(transferDay("  2000-01-10\t")).toBe("2000-01-10");
  });

  // Un 31 avril glisserait au 1er mai si on se contentait de la forme.
  it("refuse un jour qui ne se relit pas à l'identique", () => {
    for (const value of ["2000-04-31", "2001-02-29", "2000-01-32", "2000-00-01"]) {
      expect(() => transferDay(value)).toThrow(InvalidTransferDayError);
    }
  });

  it("refuse une forme qui n'est pas AAAA-MM-JJ, y compris un instant", () => {
    for (const value of ["", "   ", "10/01/2000", "2000-1-1", "2000-01-10T00:00:00Z", "demain"]) {
      expect(() => transferDay(value)).toThrow(InvalidTransferDayError);
    }
  });
});
