import { LedgerSettings } from "../ledger-settings.js";
import {
  CommerceJournalCodeError,
  DuplicateLedgerRateError,
  InvalidLedgerCodeError,
  InvalidLedgerRateError,
  LedgerJournalFrozenError,
  SameCustomerAccountsError,
} from "../ledger-errors.js";
import { SETTINGS } from "./ledger-fixtures.js";

const AUTHOR = { staffId: "staff_1", at: new Date(0) };
const define = (overrides = {}) =>
  LedgerSettings.define("le_arcs", { ...SETTINGS, ...overrides }, AUTHOR);

describe("LedgerSettings — les réglages du journal d'une société", () => {
  it("pose les réglages, journal libre tant qu'aucun fichier n'existe", () => {
    const settings = define();
    expect(settings.toState()).toMatchObject({ journalCode: "VEFE", journalLocked: false });
    expect(
      settings.revise({ ...SETTINGS, journalCode: "VEFE2" }, AUTHOR).toState().journalCode,
    ).toBe("VEFE2");
  });

  it.each([
    ["un code vide", { journalCode: "" }],
    ["des minuscules", { personAccount: "fepart" }],
    ["plus de vingt caractères", { businessAccount: "A".repeat(21) }],
    ["un compte de taux avec espace", { salesAccounts: [{ ratePercent: 20, account: "706 100" }] }],
  ])("refuse %s", (_case, overrides) => {
    expect(() => define(overrides)).toThrow(InvalidLedgerCodeError);
  });

  it("refuse le journal du commerce", () => {
    expect(() => define({ journalCode: "VE3" })).toThrow(CommerceJournalCodeError);
  });

  it("refuse un même compte pour les particuliers et les sociétés", () => {
    expect(() => define({ businessAccount: "FEPART" })).toThrow(SameCustomerAccountsError);
  });

  it("refuse un taux écrit deux fois, en centièmes (5.5 et 5.50)", () => {
    expect(() =>
      define({
        vatAccounts: [
          { ratePercent: 5.5, account: "445705" },
          { ratePercent: 5.5, account: "445706" },
        ],
      }),
    ).toThrow(DuplicateLedgerRateError);
  });

  it("refuse un taux négatif", () => {
    expect(() => define({ salesAccounts: [{ ratePercent: -1, account: "706" }] })).toThrow(
      InvalidLedgerRateError,
    );
  });

  it("fige le journal dès qu'un fichier existe, mais laisse changer les comptes", () => {
    const locked = LedgerSettings.restore({ ...define().toState(), journalLocked: true });

    expect(() => locked.revise({ ...SETTINGS, journalCode: "VEFE2" }, AUTHOR)).toThrow(
      LedgerJournalFrozenError,
    );
    expect(locked.revise({ ...SETTINGS, personAccount: "FEPERS" }, AUTHOR).toState()).toMatchObject(
      {
        journalCode: "VEFE",
        personAccount: "FEPERS",
      },
    );
  });
});
