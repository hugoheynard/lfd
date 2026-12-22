import { AppError } from "../../../platform/shared/errors/app-error.js";
import {
  LedgerActivityMissingError,
  UnknownVatRateInRetailSaleError,
} from "../domain/errors/ledger-export-errors.js";
import { cardAccountsChannel } from "../domain/services/ledger-channel.js";
import { ledgerCsv } from "../domain/services/ledger-csv.js";
import {
  documentEntries,
  type LedgerDocument,
  type LedgerLine,
} from "../domain/services/ledger-entries.js";
import { RETAIL_CUSTOMERS_LEDGER_CODE } from "../domain/value-objects/ledger-code.js";
import {
  BTOC_SALES_ACTIVITY_ID,
  type AccountingActivity,
} from "../manual-invoicing/domain/entities/accounting-activity.js";
import type { RetailLedgerEntry } from "../retail-sales/domain/ports/retail-ledger.reader.js";

/** Ce que le libellé ajoute au numéro de commande. */
const LABEL_SUFFIXES: Readonly<Record<RetailLedgerEntry["kind"], string>> = {
  retail_sale: "",
  refund: " remboursement",
  cancellation: " remboursement annulé",
};

export interface ReadyRetailEntry {
  readonly entry: RetailLedgerEntry;
  readonly lines: readonly LedgerLine[];
}

export interface BlockedRetailEntry {
  readonly entry: RetailLedgerEntry;
  readonly reason: AppError;
}

export interface RetailLedgerTriage {
  readonly ready: readonly ReadyRetailEntry[];
  readonly blocked: readonly BlockedRetailEntry[];
}

/**
 * Trie les ventes et leurs mouvements, dans l'ordre reçu. Les mouvements d'une
 * vente retenue attendent avec elle : un remboursement sans sa vente
 * laisserait le compte des particuliers créditeur.
 *
 * @param activity l'activité des ventes aux particuliers ; absente, tout est retenu.
 */
export function triageRetailEntries(
  entries: readonly RetailLedgerEntry[],
  activity: AccountingActivity | undefined,
): RetailLedgerTriage {
  const ready: ReadyRetailEntry[] = [];
  const blocked: BlockedRetailEntry[] = [];
  const heldSales = new Map<string, AppError>();
  for (const entry of entries) {
    const held = heldSales.get(entry.saleId);
    if (held !== undefined) {
      blocked.push({ entry, reason: held });
      continue;
    }
    try {
      const lines = documentEntries(retailDocumentOf(entry, activity));
      ledgerCsv(lines);
      ready.push({ entry, lines });
    } catch (reason) {
      if (!(reason instanceof AppError)) {
        throw reason;
      }
      heldSales.set(entry.saleId, reason);
      blocked.push({ entry, reason });
    }
  }
  return { ready, blocked };
}

/** Les montants se lisent sur la vente, jamais recalculés ; aucun nom de client ne sort. */
function retailDocumentOf(
  entry: RetailLedgerEntry,
  activity: AccountingActivity | undefined,
): LedgerDocument {
  if (activity === undefined) {
    throw new LedgerActivityMissingError(BTOC_SALES_ACTIVITY_ID);
  }
  const { amounts } = entry;
  return {
    // L'annulation d'un remboursement rend la vente : elle en a le sens.
    kind: entry.kind === "refund" ? "credit_note" : "invoice",
    number: entry.orderNumber,
    issuedOn: entry.day,
    customerAccount: RETAIL_CUSTOMERS_LEDGER_CODE,
    label: `Particulier ${entry.orderNumber}${LABEL_SUFFIXES[entry.kind]}`,
    channel: cardAccountsChannel(entry.paymentAccounts),
    totalHtCents: amounts.htCents,
    totalVatCents: amounts.vatCents,
    totalTtcCents: amounts.ttcCents,
    categories: amounts.rates.map((part) => ({
      ratePercent: part.rate,
      taxableBaseCents: part.htCents,
      vatCents: part.vatCents,
    })),
    salesAccounts: amounts.rates.map(({ rate }) => {
      const account = activity.accountFor(rate, entry.day);
      if (account === null) {
        throw new UnknownVatRateInRetailSaleError(entry.orderNumber, rate, activity.name);
      }
      return { ratePercent: rate, account };
    }),
  };
}
