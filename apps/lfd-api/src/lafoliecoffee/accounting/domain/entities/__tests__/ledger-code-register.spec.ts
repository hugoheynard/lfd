import {
  LedgerCodeTakenError,
  PayerAlreadyHasLedgerCodeError,
} from "../../errors/ledger-account-errors.js";
import { LedgerCode } from "../../value-objects/ledger-code.js";
import { LedgerCodeRegister, type LedgerPayer } from "../ledger-code-register.js";

const payer = (payerCompanyId: string, legalName: string): LedgerPayer => ({
  payerCompanyId,
  legalName,
  siren: "552100554",
});

describe("LedgerCodeRegister", () => {
  it("ne propose rien à un client déjà pourvu, et départage les homonymes dans l'ordre reçu", () => {
    const register = LedgerCodeRegister.of([{ ...payer("a", "Le Chalet"), code: "C-LECHALET" }]);

    const proposals = register.proposalsFor([
      payer("a", "Le Chalet Renommé"),
      payer("b", "Le Chalet SAS"),
      payer("c", "SARL Le Chalet"),
      payer("d", ""),
    ]);

    expect(proposals.map(({ payer: { payerCompanyId }, code }) => [payerCompanyId, code])).toEqual([
      ["b", "C-LECHALET-2"],
      ["c", "C-LECHALET-3"],
      ["d", null],
    ]);
    expect(register.added).toEqual([]);
  });

  it("refuse un second code au même client", () => {
    const register = LedgerCodeRegister.of([{ ...payer("a", "Le Chalet"), code: "C-LECHALET" }]);

    expect(() => {
      register.assign(payer("a", "Le Chalet"), LedgerCode.of("C-AUTRE"));
    }).toThrow(PayerAlreadyHasLedgerCodeError);
  });

  it("refuse deux clients au même code dans une même validation", () => {
    const register = LedgerCodeRegister.of([]);
    register.assign(payer("a", "Le Chalet"), LedgerCode.of("C-LECHALET"));

    expect(() => {
      register.assign(payer("b", "Le Chalet"), LedgerCode.of("C-LECHALET"));
    }).toThrow(LedgerCodeTakenError);
    expect(register.added.map((account) => account.payerCompanyId)).toEqual(["a"]);
  });
});
