import { Injectable } from "@nestjs/common";

import { EntityLedger, type LedgerPiece } from "../../../../invoicing/channels/readings/index.js";
import { CardSettlementReader } from "../../../../payment/channels/requests/index.js";
import { FOLIE_EVENT_ISSUING_APPLICATION } from "../../invoices/domain/purchase-invoice-buyer.js";
import { orderSubject } from "../../purchase/application/purchase-subject.js";
import type { JournalPiece } from "../domain/journal-piece.js";
import { triageJournal, type JournalTriage } from "../domain/journal-triage.js";
import { BusinessLedgerCodes } from "../domain/ports/business-ledger-accounts.ports.js";
import {
  JournalExportsReader,
  PurchaseLedgerAccounts,
} from "../domain/ports/journal-exports.ports.js";
import { LedgerSettingsReader } from "../domain/ports/ledger-settings.ports.js";

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

/** Une personne, sans SIREN ; toute autre sorte est une société. */
const PERSON_BUYER = "one_off_person";

/** Une société émettrice, telle qu'un message la nomme. */
export interface LedgerEntity {
  readonly id: string;
  readonly name: string;
}

/**
 * **Ce qui n'est encore dans aucun fichier**, et ce qui peut partir : les
 * pièces `folie-event` d'une société, moins celles déjà parties. La
 * comparaison se fait par identifiant, jamais par date : une pièce tardive ne
 * se perd pas. Aucune borne de départ : le premier fichier les prend toutes.
 */
@Injectable()
export class JournalBacklog {
  constructor(
    private readonly ledger: EntityLedger,
    private readonly exports: JournalExportsReader,
    private readonly settings: LedgerSettingsReader,
    private readonly businessCodes: BusinessLedgerCodes,
    private readonly purchaseAccounts: PurchaseLedgerAccounts,
    private readonly cards: CardSettlementReader,
  ) {}

  /** Toutes les pièces émises par la billetterie, par société. */
  issuedIds(): Promise<ReadonlyMap<string, readonly string[]>> {
    return this.ledger.idsByEntity(FOLIE_EVENT_ISSUING_APPLICATION);
  }

  /** Toutes les pièces d'une société, parties ou non. */
  async allPieces(legalEntityId: string): Promise<readonly JournalPiece[]> {
    const ids = (await this.issuedIds()).get(legalEntityId) ?? [];
    return (await this.ledger.pieces(ids)).map(journalPieceOf);
  }

  /** Le reste à exporter d'une société, trié en prêtes et retenues. */
  async triage(entity: LedgerEntity, ids?: readonly string[]): Promise<JournalTriage> {
    const issued = ids ?? (await this.issuedIds()).get(entity.id) ?? [];
    const exported = await this.exports.exportedAmong(issued);
    const pending = issued.filter((id) => !exported.has(id));
    if (pending.length === 0) {
      return { ready: [], blocked: [], newPurchaseAccounts: [] };
    }
    const pieces = (await this.ledger.pieces(pending)).map(journalPieceOf);
    const [settings, businessCodes, purchaseAccounts, cardAccounts] = await Promise.all([
      this.settings.of(entity.id),
      this.businessCodes.of(entity.id),
      this.purchaseAccounts.of([...new Set(pieces.map((piece) => piece.purchaseId))]),
      this.cardAccountsOf(pieces),
    ]);
    return triageJournal(pieces, {
      entityName: entity.name,
      settings,
      businessCodes,
      purchaseAccounts,
      cardAccounts,
    });
  }

  /** Les comptes qui ont encaissé les commandes payées par carte, en une lecture. */
  private async cardAccountsOf(
    pieces: readonly JournalPiece[],
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    const paidByCard = pieces.filter(({ means }) => means === "card_paid");
    const purchaseIds = [...new Set(paidByCard.map(({ purchaseId }) => purchaseId))];
    if (purchaseIds.length === 0) {
      return new Map();
    }
    const positions = await this.cards.positionOf(purchaseIds.map(orderSubject));
    return new Map(
      positions.map(({ subject, payments }) => [
        subject.id,
        payments.filter(({ state }) => state === "paid").map(({ account }) => account),
      ]),
    );
  }
}

/** La pièce d'`invoicing`, dans le modèle du journal. */
export function journalPieceOf(piece: LedgerPiece): JournalPiece {
  return {
    invoiceId: piece.id,
    purchaseId: piece.payerCompanyId,
    kind: piece.type === CREDIT_NOTE ? "credit_note" : "invoice",
    number: piece.number,
    issuedOn: piece.issuedOn,
    buyerName: piece.buyerName,
    buyerKind: piece.buyerKind === PERSON_BUYER ? "person" : "business",
    buyerSiren: piece.buyerKind === PERSON_BUYER ? null : piece.buyerSiren,
    means: piece.settlement.means,
    totalHtCents: piece.totalHtCents,
    totalVatCents: piece.totalVatCents,
    totalTtcCents: piece.totalTtcCents,
    vatShares: piece.vatShares.map(({ rate, taxableBaseCents, vatCents }) => ({
      ratePercent: rate,
      taxableBaseCents,
      vatCents,
    })),
  };
}
