import {
  CreditDuringCollectionError,
  InvoiceCollectionAmountError,
  InvoiceCollectionTransitionError,
  InvoiceSettlementNoteRequiredError,
} from "../errors/invoice-collection-errors.js";
import type { StaffStamp } from "./collection-batch.js";
import { SETTLEMENT_NOTE_MAX, type CollectionExclusionReason } from "./order-collection.js";

export type InvoiceCollectionStateName =
  | "due"
  | "batched"
  | "excluded"
  | "collected"
  | "returned"
  | "settled_otherwise"
  | "settled_by_transfer"
  | "written_off"
  /** Annulée par un avoir total : TERMINAL, montant 0. */
  | "nothing_due";

export interface InvoiceCollectionState {
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  /** Le lot attend une clôture du payeur APRÈS cet instant. */
  readonly issuedAt: Date;
  readonly state: InvoiceCollectionStateName;
  readonly batchId: string | null;
  readonly lineRank: number | null;
  readonly exclusionReason: CollectionExclusionReason | null;
  readonly amountCents: number;
  readonly settledNote: string | null;
  readonly settledByStaffId: string | null;
  readonly bankTransferId: string | null;
  readonly updatedAt: Date;
}

/** Ce que l'émission fournit. */
export interface InvoiceToCollect {
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  readonly amountCents: number;
  readonly issuedAt: Date;
}

const OPEN = ["due", "excluded"] as const;

/** Hors d'une ligne de lot, sans raison d'exclusion. */
const OUT_OF_LINE = { batchId: null, lineRank: null, exclusionReason: null } as const;

/**
 * **L'état d'encaissement d'une facture libre au prélèvement**
 * (`plan-facture-libre-au-prelevement.md`, § 2.1).
 *
 * Distinct d'`OrderCollection`, qui suit une COMMANDE : une facture libre n'est
 * jamais annulée ni réévaluée, elle se corrige par un avoir. Et son absence ne
 * vaut pas `due` : sans ligne, une facture n'attend aucun prélèvement.
 *
 * Chaque transition refuse ce qui encaisserait deux fois.
 */
export class InvoiceCollection {
  private constructor(private state: InvoiceCollectionState) {}

  /** Une facture vient d'être émise au prélèvement. @throws {InvoiceCollectionAmountError} */
  static await(invoice: InvoiceToCollect): InvoiceCollection {
    if (!Number.isSafeInteger(invoice.amountCents) || invoice.amountCents <= 0) {
      throw new InvoiceCollectionAmountError(invoice.invoiceNumber, invoice.amountCents);
    }
    return new InvoiceCollection({
      ...invoice,
      ...OUT_OF_LINE,
      state: "due",
      settledNote: null,
      settledByStaffId: null,
      bankTransferId: null,
      updatedAt: invoice.issuedAt,
    });
  }

  static rehydrate(state: InvoiceCollectionState): InvoiceCollection {
    return new InvoiceCollection(state);
  }

  /** `due` ou `excluded` → `batched`. */
  batch(batchId: string, lineRank: number, at: Date): void {
    this.assertIn(OPEN, "entrer dans un lot");
    this.move({ state: "batched", batchId, lineRank, exclusionReason: null }, at);
  }

  /** `due` ou `excluded` → `excluded` : elle se représente au lot suivant. */
  exclude(reason: CollectionExclusionReason, at: Date): void {
    this.assertIn(OPEN, "être écartée du prélèvement");
    this.move({ ...OUT_OF_LINE, state: "excluded", exclusionReason: reason }, at);
  }

  /** `batched` → `due` : son lot a été annulé avant dépôt. */
  release(at: Date): void {
    this.assertIn(["batched"], "sortir d'un lot annulé");
    this.move({ ...OUT_OF_LINE, state: "due" }, at);
  }

  /** `batched` → `collected` : son lot a été déposé. */
  collect(at: Date): void {
    this.assertIn(["batched"], "être prélevée");
    this.move({ state: "collected" }, at);
  }

  /** `collected` → `due` : la banque a rejeté le fichier entier, rien n'a été prélevé. */
  releaseRejected(at: Date): void {
    this.assertIn(["collected"], "sortir d'un lot rejeté par la banque");
    this.move({ ...OUT_OF_LINE, state: "due" }, at);
  }

  /** `collected` → `returned` : elle garde sa ligne, qui la relie au retour. */
  bounce(at: Date): void {
    this.assertIn(["collected"], "revenir impayée de la banque");
    this.move({ state: "returned" }, at);
  }

  /** `returned` → `due` : elle entrera au prochain lot. */
  represent(at: Date): void {
    this.assertIn(["returned"], "être représentée à la banque");
    this.move({ ...OUT_OF_LINE, state: "due" }, at);
  }

  /** `returned` → `written_off` : la note vit sur le retour. */
  writeOff(at: Date): void {
    this.assertIn(["returned"], "être passée en perte");
    this.move({ ...OUT_OF_LINE, state: "written_off" }, at);
  }

  /** `returned` → `settled_otherwise`, avec toute sa ligne, par le retour. */
  settleReturned(note: string, stamp: StaffStamp): void {
    this.assertIn(["returned"], "être réglée autrement après un retour");
    this.settle(note, stamp);
  }

  /** `due` ou `excluded` → `settled_otherwise`. */
  settleOtherwise(note: string, stamp: StaffStamp): void {
    this.assertIn(OPEN, "être réglée autrement");
    this.settle(note, stamp);
  }

  /** `due` ou `excluded` → `settled_by_transfer` : le virement reçu est le règlement. */
  settleByTransfer(bankTransferId: string, stamp: StaffStamp): void {
    this.assertIn(OPEN, "être réglée par un virement reçu");
    this.move(
      {
        ...OUT_OF_LINE,
        state: "settled_by_transfer",
        settledByStaffId: stamp.staffId,
        bankTransferId,
      },
      stamp.at,
    );
  }

  /**
   * Un avoir est-il possible maintenant ? À demander AVANT de prendre son
   * numéro. À prélever, seul l'avoir total l'est : le lot débiterait le montant
   * d'avant un avoir partiel. Dans un lot ou revenue impayée, le geste en cours
   * se finit d'abord.
   *
   * @throws {CreditDuringCollectionError}
   */
  assertCreditable(total: boolean): void {
    const { state, invoiceNumber } = this.state;
    if (state === "batched" || state === "returned") {
      throw new CreditDuringCollectionError(invoiceNumber, state);
    }
    if ((state === "due" || state === "excluded") && !total) {
      throw new CreditDuringCollectionError(invoiceNumber, "partial");
    }
  }

  /**
   * L'avoir vient d'être émis. Il baisse ce qui serait débité si la banque
   * renvoyait une facture déjà prélevée ; entier, plus rien ne se prélève.
   * Réglée hors du prélèvement ou passée en perte : rien à changer ici.
   */
  credited(creditedCents: number, at: Date): void {
    if (!["due", "excluded", "collected"].includes(this.state.state)) {
      return;
    }
    const left = this.state.amountCents - creditedCents;
    this.move(
      left > 0 ? { amountCents: left } : { ...OUT_OF_LINE, state: "nothing_due", amountCents: 0 },
      at,
    );
  }

  get invoiceId(): string {
    return this.state.invoiceId;
  }
  get stateName(): InvoiceCollectionStateName {
    return this.state.state;
  }
  get amountCents(): number {
    return this.state.amountCents;
  }

  toPersistence(): InvoiceCollectionState {
    return this.state;
  }

  private settle(note: string, stamp: StaffStamp): void {
    const trimmed = note.trim();
    if (trimmed === "") {
      throw new InvoiceSettlementNoteRequiredError(this.state.invoiceNumber);
    }
    this.move(
      {
        ...OUT_OF_LINE,
        state: "settled_otherwise",
        settledNote: trimmed.slice(0, SETTLEMENT_NOTE_MAX),
        settledByStaffId: stamp.staffId,
      },
      stamp.at,
    );
  }

  private move(next: Partial<InvoiceCollectionState>, at: Date): void {
    this.state = { ...this.state, ...next, updatedAt: at };
  }

  private assertIn(allowed: readonly InvoiceCollectionStateName[], gesture: string): void {
    if (!allowed.includes(this.state.state)) {
      throw new InvoiceCollectionTransitionError(
        this.state.invoiceNumber,
        this.state.state,
        gesture,
      );
    }
  }
}
