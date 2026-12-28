import { BusinessLedgerAccount } from "../business-ledger-account.js";
import {
  BusinessAccountAlreadyOpenError,
  BusinessAccountIsCommonError,
  InvalidLedgerCodeError,
  InvalidLedgerSirenError,
} from "../ledger-errors.js";

const COMMON = { personAccount: "FEPART", businessAccount: "FEPRO" };
const open = (siren: string, code: string) =>
  BusinessLedgerAccount.open(
    { legalEntityId: "le_arcs", siren, code, openedAt: new Date(0), openedByStaffId: "staff_1" },
    COMMON,
  );

describe("BusinessLedgerAccount — le compte d'une société acheteuse", () => {
  it("s'ouvre avec un code à elle", () => {
    expect(open("552100554", "FECHIRAC").toState().code).toBe("FECHIRAC");
  });

  it("refuse un SIREN qui n'a pas neuf chiffres", () => {
    expect(() => open("55210055", "FECHIRAC")).toThrow(InvalidLedgerSirenError);
  });

  it("refuse un code mal formé", () => {
    expect(() => open("552100554", "fe chirac")).toThrow(InvalidLedgerCodeError);
  });

  it.each(["FEPART", "FEPRO"])("refuse le compte commun %s", (code) => {
    expect(() => open("552100554", code)).toThrow(BusinessAccountIsCommonError);
  });

  it("est figé : le même code se confirme, un autre est refusé", () => {
    const account = open("552100554", "FECHIRAC");
    expect(() => account.confirm("FECHIRAC")).not.toThrow();
    expect(() => account.confirm("FECHIRAC2")).toThrow(BusinessAccountAlreadyOpenError);
  });
});
