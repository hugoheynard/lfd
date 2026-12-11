import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  EntityMonthLedger,
  type LedgerPiece,
} from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { ledgerCsv } from "../../domain/services/ledger-csv.js";
import { MissingLedgerCodesError } from "../../domain/errors/ledger-export-errors.js";
import { LedgerAccountsReader } from "../../domain/ports/ledger-code-register.repository.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { ledgerEntries, type LedgerDocument } from "../../domain/services/ledger-entries.js";
import { ExportLedgerQuery } from "./ledger-export-queries.js";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/** Le fichier et le nom qu'on propose au navigateur. */
export interface LedgerFile {
  readonly csv: string;
  readonly fileName: string;
}

/**
 * Le journal VE3 d'une société pour un mois : la lecture nommée du bloc
 * `invoicing`, puis le service pur qui écrit chaque pièce. Seules les pièces
 * vendues par La Folie Coffee y entrent : ses comptes de ventes ne valent que
 * pour elles. Un mois sans pièce
 * rend l'en-tête seul ; une société inconnue est un 404, jamais un fichier
 * vide qu'on prendrait pour un mois calme.
 *
 * @throws {LegalEntityNotFoundError} l'identifiant ne désigne aucune société.
 * @throws {MissingLedgerCodesError} un client du mois n'a pas de code figé.
 */
@QueryHandler(ExportLedgerQuery)
export class ExportLedgerHandler implements IQueryHandler<ExportLedgerQuery, LedgerFile> {
  constructor(
    private readonly entities: EntityNames,
    private readonly ledger: EntityMonthLedger,
    private readonly accounts: LedgerAccountsReader,
  ) {}

  async execute(query: ExportLedgerQuery): Promise<LedgerFile> {
    const names = await this.entities.namesOf([query.legalEntityId]);
    if (!names.has(query.legalEntityId)) {
      throw new LegalEntityNotFoundError(query.legalEntityId);
    }
    const [pieces, accounts] = await Promise.all([
      this.ledger.of(
        query.legalEntityId,
        LAFOLIECOFFEE_ISSUING_APPLICATION,
        query.year,
        query.month,
      ),
      this.accounts.all(),
    ]);
    const codes = new Map(accounts.map((account) => [account.payerCompanyId, account.code]));
    const monthTag = `${String(query.year)}-${String(query.month).padStart(2, "0")}`;
    return {
      csv: ledgerCsv(ledgerEntries(ledgerDocuments(pieces, codes))),
      fileName: `VE3-${monthTag}.csv`,
    };
  }
}

/** Les pièces, chacune sous le code figé de son payeur — jamais recalculé du nom. */
function ledgerDocuments(
  pieces: readonly LedgerPiece[],
  codes: ReadonlyMap<string, string>,
): readonly LedgerDocument[] {
  const missing = new Map<string, string>();
  const documents = pieces.flatMap((piece) => {
    const code = codes.get(piece.payerCompanyId);
    if (code === undefined) {
      missing.set(piece.payerCompanyId, piece.buyerName);
      return [];
    }
    return [ledgerDocumentOf(piece, code)];
  });
  if (missing.size > 0) {
    throw new MissingLedgerCodesError([...missing.values()]);
  }
  return documents;
}

function ledgerDocumentOf(piece: LedgerPiece, customerAccount: string): LedgerDocument {
  return {
    customerAccount,
    kind: piece.type === CREDIT_NOTE ? "credit_note" : "invoice",
    number: piece.number,
    issuedOn: piece.issuedOn,
    buyerName: piece.buyerName,
    totalHtCents: piece.totalHtCents,
    totalVatCents: piece.totalVatCents,
    totalTtcCents: piece.totalTtcCents,
    categories: piece.vatShares.map((share) => ({
      ratePercent: share.rate,
      taxableBaseCents: share.taxableBaseCents,
      vatCents: share.vatCents,
    })),
  };
}
