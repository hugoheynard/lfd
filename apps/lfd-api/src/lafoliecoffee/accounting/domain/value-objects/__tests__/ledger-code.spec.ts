import { LEDGER_CODE_MAX_LENGTH } from "@lfd/backoffice-contracts";

import { InvalidLedgerCodeError } from "../../errors/ledger-account-errors.js";
import { LedgerCode } from "../ledger-code.js";

const FREE: ReadonlySet<string> = new Set();

describe("LedgerCode.propose", () => {
  it.each([
    ["La Folie Douce SAS", "C-LAFOLIEDOUCE"],
    ["S.A.R.L. L'Étoile & Co", "C-LETOILECO"],
    ["SASU Café des Arts", "C-CAFEDESARTS"],
    ["Cœur des Alpes", "C-COEURDESALPES"],
    ["Commune de Megève", "C-COMMUNEDEMEGEVE"],
    ["Dupont, S.A.S.", "C-DUPONT"],
    ["Dupont (SARL)", "C-DUPONT"],
    ["Straße 12", "C-STRASSE12"],
    // Un sigle ne se retire que comme mot entier.
    ["Sasha", "C-SASHA"],
    ["Sarlat Traiteur", "C-SARLATTRAITEUR"],
    ["Maison Visa", "C-MAISONVISA"],
    // Un nom qui n'est qu'un sigle reste entier.
    ["SAS", "C-SAS"],
    ["S.A.", "C-SA"],
  ])("« %s » donne %s", (name, code) => {
    expect(LedgerCode.propose(name, FREE)?.value).toBe(code);
  });

  it.each(["", "   ", "東京", "&&"])("ne propose rien pour « %s »", (name) => {
    expect(LedgerCode.propose(name, FREE)).toBeNull();
  });

  it("donne le premier rang libre à un homonyme", () => {
    expect(LedgerCode.propose("Le Chalet", new Set(["C-LECHALET"]))?.value).toBe("C-LECHALET-2");
    expect(LedgerCode.propose("Le Chalet", new Set(["C-LECHALET", "C-LECHALET-2"]))?.value).toBe(
      "C-LECHALET-3",
    );
  });

  it("tient la longueur, rang compris, et reste bien formé", () => {
    const name = "A".repeat(LEDGER_CODE_MAX_LENGTH * 2);
    const first = LedgerCode.propose(name, FREE)?.value ?? "";
    const second = LedgerCode.propose(name, new Set([first]))?.value ?? "";

    expect(first).toHaveLength(LEDGER_CODE_MAX_LENGTH);
    expect(second).toHaveLength(LEDGER_CODE_MAX_LENGTH);
    expect(second.endsWith("-2")).toBe(true);
    expect(LedgerCode.of(second).value).toBe(second);
  });
});

describe("LedgerCode.of", () => {
  it("accepte un code corrigé à la main", () => {
    expect(LedgerCode.of(" C-CHALET73 ").value).toBe("C-CHALET73");
  });

  it.each(["", "C-", "LECHALET", "C-le", "C-LE CHALET", "C-LÉ", "C-LE-CHALET", "C-LE-"])(
    "refuse « %s »",
    (raw) => {
      expect(() => LedgerCode.of(raw)).toThrow(InvalidLedgerCodeError);
    },
  );

  it("refuse un code trop long", () => {
    expect(() => LedgerCode.of(`C-${"A".repeat(LEDGER_CODE_MAX_LENGTH)}`)).toThrow(
      InvalidLedgerCodeError,
    );
  });
});
