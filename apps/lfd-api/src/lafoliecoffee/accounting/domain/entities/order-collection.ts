import {
  OrderCollectionTransitionError,
  SettlementNoteRequiredError,
} from "../errors/collection-errors.js";
import {
  CollectionAmountNotPositiveError,
  NothingDueOrderError,
} from "../errors/nothing-due-errors.js";
import type { StaffStamp } from "./collection-batch.js";

export type OrderCollectionStateName =
  | "due"
  | "batched"
  | "excluded"
  | "collected"
  | "settled_otherwise"
  /** Sa ligne est revenue de la banque (R5a) : elle la garde, hors des états ouverts. */
  | "returned"
  /** Passée en perte après un retour. */
  | "written_off"
  /**
   * La commande a été annulée par l'équipe (lot C5, C5.4) : TERMINAL. Aucune
   * transition ne la nomme dans ses états de départ, donc toutes la refusent.
   */
  | "cancelled"
  /**
   * Réglée par un virement reçu (`le-paiement-par-virement.md`,
   * V7) : TERMINAL, elle cite son virement. Aucune transition ne la reprend.
   */
  | "settled_by_transfer"
  /**
   * Son montant facturable est nul (`commandes-a-zero-et-offertes.md`,
   * § 3) : TERMINAL, montant 0. Écrite à l'émission de sa facture ; jamais
   * en lot, jamais réglée.
   */
  | "nothing_due";

/** Pourquoi une commande a été écartée. Des VALEURS : elles vivent en base. */
export type CollectionExclusionReason =
  | "no_mandate"
  | "payer_detached"
  | "one_off_consumed"
  | "ambiguous_creditor"
  /** Un bon qu'on ne sait pas facturer — le-prelevement-suit-la-facture. */
  | "unbillable"
  /** Un bon d'une facture émise qui tomberait sur plusieurs mandats (E4). */
  | "invoice_split"
  /** Son payeur est un de nos restaurants : jamais prélevé (Hugo, 2026-12-15). */
  | "in_house_payer";

export interface OrderCollectionState {
  readonly orderId: string;
  readonly state: OrderCollectionStateName;
  readonly batchId: string | null;
  readonly lineRank: number | null;
  readonly exclusionReason: CollectionExclusionReason | null;
  readonly amountCents: number;
  readonly settledNote: string | null;
  readonly settledByStaffId: string | null;
  /** Le virement reçu qui l'a réglée — posé ⇔ `settled_by_transfer`. */
  readonly bankTransferId: string | null;
  readonly updatedAt: Date;
}

/** La longueur d'une note de règlement : assez pour une référence de virement. */
export const SETTLEMENT_NOTE_MAX = 500;

/**
 * **L'état d'encaissement d'UNE commande** (plan §2, diagramme d'états).
 *
 * L'absence de ligne vaut `due` : `OrderCollection.due()` est ce que
 * l'adaptateur rend pour une commande prélevable qu'aucun lot n'a encore vue.
 * Un bon à montant facturable nul n'est jamais `due` : il est `nothing_due`,
 * terminal, et c'est la seule ligne à montant 0.
 * Chaque transition refuse ce que le diagramme n'autorise pas — c'est ici, et
 * pas dans un handler, qu'on apprend qu'une commande prélevée ne se « règle »
 * plus autrement.
 */
export class OrderCollection {
  private constructor(private state: OrderCollectionState) {}

  /** @throws {CollectionAmountNotPositiveError} un montant nul ou négatif. */
  static due(orderId: string, amountCents: number, at: Date): OrderCollection {
    assertPositive(orderId, amountCents);
    return new OrderCollection({
      orderId,
      state: "due",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      amountCents,
      settledNote: null,
      settledByStaffId: null,
      bankTransferId: null,
      updatedAt: at,
    });
  }

  /**
   * La ligne d'une commande au compte annulée qu'aucun lot n'a encore vue
   * (l'absence de ligne vaut `due`) : née fermée (C5.4).
   */
  static closedAtCancellation(orderId: string, amountCents: number, at: Date): OrderCollection {
    assertPositive(orderId, amountCents);
    const collection = OrderCollection.due(orderId, amountCents, at);
    collection.close(at);
    return collection;
  }

  /**
   * **Le bon qui n'a rien à régler**, sans ligne jusque-là : son montant
   * facturable est nul. Seule fabrique d'un montant 0.
   */
  static nothingDue(orderId: string, at: Date): OrderCollection {
    return new OrderCollection({
      orderId,
      state: "nothing_due",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      amountCents: 0,
      settledNote: null,
      settledByStaffId: null,
      bankTransferId: null,
      updatedAt: at,
    });
  }

  static rehydrate(state: OrderCollectionState): OrderCollection {
    return new OrderCollection(state);
  }

  /** `due` ou `excluded` → `batched` (la raison a disparu). */
  batch(batchId: string, lineRank: number, at: Date): void {
    this.assertIn(["due", "excluded"], "entrer dans un lot");
    this.move({ state: "batched", batchId, lineRank, exclusionReason: null }, at);
  }

  /** `due` ou `excluded` → `excluded` (la raison peut changer d'un lot à l'autre). */
  exclude(reason: CollectionExclusionReason, at: Date): void {
    this.assertIn(["due", "excluded"], "être écartée");
    this.move({ state: "excluded", batchId: null, lineRank: null, exclusionReason: reason }, at);
  }

  /**
   * `due` ou `excluded` → même état, nouveau montant : sa commande au compte a
   * été modifiée avant toute facture ni tout lot (voir
   * `documentation/commandes/modification/modifier-une-commande.md`, § 2.6 « L'argent au compte »). Une ligne engagée ne se
   * réévalue pas : le lot ou le prélèvement porte déjà l'ancien montant.
   */
  revalue(amountCents: number, at: Date): void {
    this.assertIn(["due", "excluded"], "changer de montant avec sa commande");
    assertPositive(this.state.orderId, amountCents);
    this.state = { ...this.state, amountCents, updatedAt: at };
  }

  /**
   * `due` ou `excluded` → même état, au montant facturable : sa commande
   * vient d'être SOLDÉE (plan
   * plan E6c2 (`documentation/commandes/bon-de-livraison.md`),
   * § 4 BLOQUANT 5) — une ligne née sur le total commandé prend ce qui est
   * parti. `excluded` suit aussi : elle est libre, et {@link batch} la reprend
   * plus tard AVEC son montant (relu le 2026-10-25). Une ligne engagée porte
   * déjà le sien, et le gel refuse de réécrire le solde d'une commande engagée.
   *
   * @returns `false` : rien à changer (autre état, ou même montant).
   */
  alignOnSettlement(amountCents: number, at: Date): boolean {
    if (this.state.state === "nothing_due") {
      if (amountCents === 0) {
        return false;
      }
      throw new NothingDueOrderError(this.state.orderId);
    }
    const open = this.state.state === "due" || this.state.state === "excluded";
    if (!open || this.state.amountCents === amountCents) {
      return false;
    }
    assertPositive(this.state.orderId, amountCents);
    this.state = { ...this.state, amountCents, updatedAt: at };
    return true;
  }

  /**
   * `due` ou `excluded` → `cancelled` : sa commande a été annulée par l'équipe
   * (C5.4). Ferme la ligne pour de bon — c'est ce qui rend impossible, et non
   * seulement refusé par un contrôle, qu'un lot ou un règlement la reprenne.
   */
  close(at: Date): void {
    this.assertIn(["due", "excluded"], "être fermée par l'annulation de sa commande");
    this.move({ state: "cancelled", batchId: null, lineRank: null, exclusionReason: null }, at);
  }

  /**
   * Toute ligne OUVERTE (`due` ou `excluded`) → `nothing_due` : son montant
   * facturable est devenu nul (révision vers zéro, solde à zéro, émission de
   * sa facture). La ligne n'est pas supprimée : elle change d'état, son
   * montant passe à 0 et sa raison d'exclusion s'efface. Déjà `nothing_due` :
   * rien à faire.
   *
   * @returns `false` : elle l'était déjà.
   * @throws {OrderCollectionTransitionError} une ligne engagée (lot,
   *         prélèvement, règlement, annulation).
   */
  becomeNothingDue(at: Date): boolean {
    if (this.state.state === "nothing_due") {
      return false;
    }
    this.assertIn(["due", "excluded"], "n'avoir plus rien à régler");
    this.state = {
      ...this.state,
      state: "nothing_due",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      amountCents: 0,
      updatedAt: at,
    };
    return true;
  }

  /** `batched` → `due` : son lot a été annulé avant dépôt. */
  release(at: Date): void {
    this.assertIn(["batched"], "sortir d'un lot annulé");
    this.move({ state: "due", batchId: null, lineRank: null, exclusionReason: null }, at);
  }

  /**
   * `collected` → `due` : le fichier de son lot a été rejeté entier par la
   * banque (PSR1) — rien n'a été prélevé. Une commande `returned` n'est pas
   * concernée : son retour attend une décision humaine. La ligne du lot garde
   * la liste de ses commandes ; c'est elle, la trace.
   */
  releaseRejected(at: Date): void {
    this.assertIn(["collected"], "sortir d'un lot rejeté par la banque");
    this.move({ state: "due", batchId: null, lineRank: null, exclusionReason: null }, at);
  }

  /** `batched` → `collected` : son lot a été déposé. */
  collect(at: Date): void {
    this.assertIn(["batched"], "être prélevée");
    this.state = { ...this.state, state: "collected", updatedAt: at };
  }

  /**
   * `collected` → `returned` : la banque a rejeté ou retourné sa ligne. Elle
   * garde sa ligne — c'est ce qui la relie au retour — et ne revient à aucun
   * lot d'elle-même (plan `retours-bancaires.md`).
   */
  bounce(at: Date): void {
    this.assertIn(["collected"], "revenir de la banque");
    this.state = { ...this.state, state: "returned", updatedAt: at };
  }

  /** `returned` → `due` : re-présentée, elle entrera au prochain lot ; le retour garde la trace. */
  represent(at: Date): void {
    this.assertIn(["returned"], "être re-présentée");
    this.move({ state: "due", batchId: null, lineRank: null, exclusionReason: null }, at);
  }

  /** `returned` → `written_off` : passée en perte (la note vit sur le retour). */
  writeOff(at: Date): void {
    this.assertIn(["returned"], "être passée en perte");
    this.move({ state: "written_off", batchId: null, lineRank: null, exclusionReason: null }, at);
  }

  /**
   * `returned` → `settled_otherwise` : sa ligne revenue a été réglée par un
   * autre chemin. Distinct de `settleOtherwise` : une commande retournée ne
   * se règle qu'avec toute sa ligne, par le retour.
   *
   * @throws {SettlementNoteRequiredError} note vide.
   */
  settleReturned(note: string, stamp: StaffStamp): void {
    this.assertIn(["returned"], "être réglée autrement après un retour");
    this.settle(note, stamp);
  }

  /**
   * `due` ou `excluded` → `settled_otherwise`, avec une note.
   *
   * @throws {SettlementNoteRequiredError} note vide.
   */
  settleOtherwise(note: string, stamp: StaffStamp): void {
    this.assertIn(["due", "excluded"], "être réglée autrement");
    this.settle(note, stamp);
  }

  /**
   * `due` ou `excluded` → `settled_by_transfer` : la facture de la commande
   * est réglée par un virement reçu (V7). Distinct de {@link settleOtherwise} :
   * le règlement est le virement lui-même, qu'elle cite ; aucune note. Une
   * commande engagée dans un lot, prélevée ou déjà réglée la refuse.
   */
  settleByTransfer(bankTransferId: string, stamp: StaffStamp): void {
    this.assertIn(["due", "excluded"], "être réglée par un virement reçu");
    this.state = {
      ...this.state,
      state: "settled_by_transfer",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      settledNote: null,
      settledByStaffId: stamp.staffId,
      bankTransferId,
      updatedAt: stamp.at,
    };
  }

  private settle(note: string, stamp: StaffStamp): void {
    const trimmed = note.trim();
    if (trimmed === "") {
      throw new SettlementNoteRequiredError();
    }
    this.state = {
      ...this.state,
      state: "settled_otherwise",
      batchId: null,
      lineRank: null,
      exclusionReason: null,
      settledNote: trimmed.slice(0, SETTLEMENT_NOTE_MAX),
      settledByStaffId: stamp.staffId,
      updatedAt: stamp.at,
    };
  }

  get orderId(): string {
    return this.state.orderId;
  }
  get stateName(): OrderCollectionStateName {
    return this.state.state;
  }
  get exclusionReason(): CollectionExclusionReason | null {
    return this.state.exclusionReason;
  }
  get amountCents(): number {
    return this.state.amountCents;
  }

  toPersistence(): OrderCollectionState {
    return this.state;
  }

  private move(
    next: Pick<OrderCollectionState, "state" | "batchId" | "lineRank" | "exclusionReason">,
    at: Date,
  ): void {
    this.state = { ...this.state, ...next, updatedAt: at };
  }

  /** @throws {NothingDueOrderError} la ligne n'a rien à régler — terminal, quel que soit le geste. */
  private assertIn(allowed: readonly OrderCollectionStateName[], gesture: string): void {
    if (this.state.state === "nothing_due") {
      throw new NothingDueOrderError(this.state.orderId);
    }
    if (!allowed.includes(this.state.state)) {
      throw new OrderCollectionTransitionError(this.state.orderId, this.state.state, gesture);
    }
  }
}

/** Un montant à encaisser est strictement positif hors de `nothing_due`. */
function assertPositive(orderId: string, amountCents: number): void {
  if (!(amountCents > 0)) {
    throw new CollectionAmountNotPositiveError(orderId, amountCents);
  }
}
