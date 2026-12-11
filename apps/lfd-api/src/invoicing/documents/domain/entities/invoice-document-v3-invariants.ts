import type { InvoiceVatBreakdown } from "@lfd/money";

import { InvalidInvoiceError } from "../../../invoice/domain/errors/invoice-errors.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDocumentLineV3,
} from "./invoice-document.types.js";

/**
 * Ce que le corps v3 ajoute aux invariants des lignes v2
 * (`plan-facture-libre.md`, § 2.9) — une remise de ligne en montant
 * entière, positive et motivée, des groupes d'un seul tenant, et des motifs
 * de document qui nomment chacun une part de la ventilation.
 *
 * @throws {InvalidInvoiceError}
 */
export function assertBodyV3Additions(
  lines: readonly InvoiceDocumentLineV3[],
  reasons: readonly InvoiceAllowanceChargeReason[],
  vat: InvoiceVatBreakdown,
): void {
  for (const line of lines) {
    assertLineAllowanceAmount(line);
  }
  assertContiguousHeadings(lines);
  assertDocumentReasons(reasons, vat);
}

/** BT-136 en centimes entiers strictement positifs, BT-139 non vide. */
function assertLineAllowanceAmount(line: InvoiceDocumentLineV3): void {
  const allowance = line.lineAllowance;
  if (allowance === undefined) {
    return;
  }
  if (
    !Number.isSafeInteger(allowance.amountCents) ||
    allowance.amountCents <= 0 ||
    allowance.reason.trim() === ""
  ) {
    throw new InvalidInvoiceError(
      `ligne ${line.label}`,
      "une remise de ligne en montant porte des centimes entiers positifs et un motif",
    );
  }
}

/**
 * Un intitulé non vide, et les lignes d'un groupe qui se suivent : un groupe
 * rouvert plus bas imprimerait deux sous-totaux sous le même intitulé.
 */
function assertContiguousHeadings(lines: readonly InvoiceDocumentLineV3[]): void {
  const closed = new Set<string>();
  let current: string | undefined;
  for (const line of lines) {
    const { heading } = line;
    if (heading?.trim() === "") {
      throw new InvalidInvoiceError(`ligne ${line.label}`, "un groupe sans intitulé");
    }
    if (heading === current) {
      continue;
    }
    if (current !== undefined) {
      closed.add(current);
    }
    if (heading !== undefined && closed.has(heading)) {
      throw new InvalidInvoiceError(
        `groupe ${heading}`,
        "les lignes d'un groupe se suivent : le groupe est rouvert plus bas",
      );
    }
    current = heading;
  }
}

/** Un motif par part nommée, jamais vide, jamais deux fois, jamais sur une part absente. */
function assertDocumentReasons(
  reasons: readonly InvoiceAllowanceChargeReason[],
  vat: InvoiceVatBreakdown,
): void {
  const seen = new Set<string>();
  for (const reason of reasons) {
    const kind = reason.isCharge ? "frais" : "remise";
    const id = `${kind}:${reason.key}`;
    if (reason.reason.trim() === "" || seen.has(id)) {
      throw new InvalidInvoiceError(
        `${kind} ${reason.key}`,
        "un motif de document vide, ou donné deux fois",
      );
    }
    seen.add(id);
    const known = vat.categories.some((category) =>
      (reason.isCharge ? category.charges : category.allowances).some(
        (part) => part.key === reason.key,
      ),
    );
    if (!known) {
      throw new InvalidInvoiceError(
        `${kind} ${reason.key}`,
        "un motif nomme une part absente de la ventilation",
      );
    }
  }
}
