import { LEDGER_CODE_MAX_LENGTH } from "@lfd/backoffice-contracts";

import {
  InvalidLedgerCodeError,
  ReservedLedgerCodeError,
} from "../../errors/ledger-account-errors.js";
import { LedgerCode, RETAIL_CUSTOMERS_LEDGER_CODE } from "../ledger-code.js";

const FREE: ReadonlySet<string> = new Set();

describe("LedgerCode.propose", () => {
  it.each([
    ["La Folie Douce SAS", "CLAFOLIEDOUCE"],
    ["S.A.R.L. L'Étoile & Co", "CLETOILECO"],
    ["SASU Café des Arts", "CCAFEDESARTS"],
    ["Cœur des Alpes", "CCOEURDESALPE"],
    ["Commune de Megève", "CCOMMUNEDEMEG"],
    ["Dupont, S.A.S.", "CDUPONT"],
    ["Dupont (SARL)", "CDUPONT"],
    ["Straße 12", "CSTRASSE12"],
    // Un sigle ne se retire que comme mot entier.
    ["Sasha", "CSASHA"],
    ["Sarlat Traiteur", "CSARLATTRAITE"],
    ["Maison Visa", "CMAISONVISA"],
    // Un nom qui n'est qu'un sigle reste entier.
    ["SAS", "CSAS"],
    ["S.A.", "CSA"],
  ])("« %s » donne %s", (name, code) => {
    expect(LedgerCode.propose(name, FREE)?.value).toBe(code);
  });

  it.each(["", "   ", "東京", "&&"])("ne propose rien pour « %s »", (name) => {
    expect(LedgerCode.propose(name, FREE)).toBeNull();
  });

  it("compte le rang d'un homonyme dans les 12 caractères qui suivent le C", () => {
    expect(LedgerCode.propose("Commune de Megève", new Set(["CCOMMUNEDEMEG"]))?.value).toBe(
      "CCOMMUNEDEM-2",
    );
  });

  it("donne le premier rang libre à un homonyme", () => {
    expect(LedgerCode.propose("Le Chalet", new Set(["CLECHALET"]))?.value).toBe("CLECHALET-2");
    expect(LedgerCode.propose("Le Chalet", new Set(["CLECHALET", "CLECHALET-2"]))?.value).toBe(
      "CLECHALET-3",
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
    expect(LedgerCode.of(" CCHALET73 ").value).toBe("CCHALET73");
  });

  it.each(["", "C", "C-LECHALET", "LECHALET", "Cle", "CLE CHALET", "CLÉ", "CLE-CHALET", "CLE-"])(
    "refuse « %s »",
    (raw) => {
      expect(() => LedgerCode.of(raw)).toThrow(InvalidLedgerCodeError);
    },
  );

  it("refuse le code des ventes aux particuliers, et ne le propose jamais", () => {
    expect(() => LedgerCode.of(RETAIL_CUSTOMERS_LEDGER_CODE)).toThrow(ReservedLedgerCodeError);
    expect(RETAIL_CUSTOMERS_LEDGER_CODE).toHaveLength(LEDGER_CODE_MAX_LENGTH);
    expect(LedgerCode.propose("LFC Clien Part SAS", FREE)?.value).toBe("CLFCCLIENPA-2");
  });

  it("refuse un code trop long", () => {
    expect(() => LedgerCode.of(`C${"A".repeat(LEDGER_CODE_MAX_LENGTH)}`)).toThrow(
      InvalidLedgerCodeError,
    );
  });
});
