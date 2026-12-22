import { LEDGER_CODE_MAX_LENGTH, LEDGER_CODE_PATTERN } from "@lfd/backoffice-contracts";

import {
  InvalidLedgerCodeError,
  ReservedLedgerCodeError,
} from "../errors/ledger-account-errors.js";

const PREFIX = "C";

/**
 * Le compte commun des ventes aux particuliers, dans l'export comptable :
 * aucun client, ni les « clients divers », ne peut le porter.
 */
export const RETAIL_CUSTOMERS_LEDGER_CODE = "CLFCCLIENPART";

/** Le premier rang d'un homonyme : le premier client garde le code nu. */
const FIRST_HOMONYM_RANK = 2;

/** Ce que `NFD` ne décompose pas. `ß` passe par `toUpperCase`, qui rend `SS`. */
const LETTERS: Readonly<Record<string, string>> = { Œ: "OE", Æ: "AE", Ø: "O", Ł: "L", Đ: "D" };

/** Les sigles retirés du nom. Les plus longs d'abord : `SASU` avant `SAS`, `SAS` avant `SA`. */
const LEGAL_FORMS = [
  "SELARL",
  "SASU",
  "SARL",
  "EURL",
  "EIRL",
  "SCOP",
  "SAS",
  "SNC",
  "SCI",
  "SA",
  "EI",
] as const;

/** Chaque sigle, avec ou sans points : `SARL`, `S.A.R.L.`. */
const ANY_FORM = LEGAL_FORMS.map((form) => `${[...form].join("\\.?")}\\.?`).join("|");
const LEADING_FORM = new RegExp(`^(?:${ANY_FORM})(?=[\\s,]|$)`, "u");
const TRAILING_FORM = new RegExp(`(?:^|[\\s,(])(?:${ANY_FORM})\\)?$`, "u");

/**
 * Le **code comptable** d'un client (`CLAFOLIEDOUCE`), immuable et toujours
 * bien formé.
 */
export class LedgerCode {
  private constructor(readonly value: string) {}

  /**
   * @throws {InvalidLedgerCodeError}
   * @throws {ReservedLedgerCodeError} le code des particuliers.
   */
  static of(raw: string): LedgerCode {
    const value = raw.trim();
    if (!LEDGER_CODE_PATTERN.test(value) || value.length > LEDGER_CODE_MAX_LENGTH) {
      throw new InvalidLedgerCodeError(raw);
    }
    if (value === RETAIL_CUSTOMERS_LEDGER_CODE) {
      throw new ReservedLedgerCodeError(value);
    }
    return new LedgerCode(value);
  }

  /**
   * Le code proposé pour un nom, au premier rang libre, jamais celui des
   * particuliers. `null` quand le nom
   * n'a ni lettre ni chiffre latin : un code ne s'invente pas.
   */
  static propose(legalName: string, taken: ReadonlySet<string>): LedgerCode | null {
    const body = codeBody(legalName);
    if (body === "") {
      return null;
    }
    for (let rank = FIRST_HOMONYM_RANK - 1; ; rank += 1) {
      const suffix = rank < FIRST_HOMONYM_RANK ? "" : `-${String(rank)}`;
      const room = LEDGER_CODE_MAX_LENGTH - PREFIX.length - suffix.length;
      const value = `${PREFIX}${body.slice(0, room)}${suffix}`;
      if (value !== RETAIL_CUSTOMERS_LEDGER_CODE && !taken.has(value)) {
        return new LedgerCode(value);
      }
    }
  }
}

/** Le nom sans sa forme juridique ; la forme reste si elle est tout le nom. */
function codeBody(legalName: string): string {
  const name = legalName
    .toUpperCase()
    .replace(/[ŒÆØŁĐ]/gu, (letter) => LETTERS[letter] ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();
  const stripped = alphanumeric(name.replace(LEADING_FORM, "").trim().replace(TRAILING_FORM, ""));
  return stripped === "" ? alphanumeric(name) : stripped;
}

function alphanumeric(text: string): string {
  return text.replace(/[^A-Z0-9]/gu, "");
}
