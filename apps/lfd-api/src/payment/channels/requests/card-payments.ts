import type {
  CardCollection,
  CardIntentState,
  IntentCancellation,
} from "../../card/domain/ports/card-provider-types.js";
import type { CardSubject, SubjectPaymentRole, SubjectSettledState } from "../subjects/index.js";

/**
 * Une intention créée chez le prestataire, pas encore rattachée — ce que
 * `prepare` rend et qu'`attach` (ou `release`) reprend tel quel. L'appelant
 * n'y lit que `providerRef` (qu'il garde sur son sujet, `orders` en P0) : le
 * compte y est choisi par le bloc, jamais par lui.
 */
export interface PreparedCardPayment {
  readonly account: string;
  readonly providerRef: string;
  readonly amountCents: number;
}

/** Ce que `prepare` rend au navigateur, par l'appelant : l'instruction de collecte. */
export interface CardPaymentPreparation {
  readonly prepared: PreparedCardPayment;
  readonly collection: CardCollection;
}

/**
 * D'où naît l'intention, quand ce n'est pas l'écran du sujet : la page d'un
 * lien de paiement. La ligne le porte, immuable.
 */
export interface CardPaymentSource {
  readonly payLinkId: string;
}

/**
 * **Le payeur d'une intention**, quand l'appelant le connaît et que c'est bien
 * lui qui paie (doc `documentation/payment/le-pointage-stripe.md`, § 7).
 * Le bloc en fait un client chez le prestataire, un par compte ; le nom et
 * l'adresse n'y sont jamais journalisés.
 */
export interface CardPaymentPayer {
  /** L'identifiant opaque de la personne dans l'application appelante. */
  readonly userId: string;
  readonly name: string;
  readonly email: string;
}

/**
 * **Ce que l'intention montre chez le prestataire, pour être pointée** (plan
 * `documentation/payment/le-pointage-stripe.md`, § 2) — composé par
 * l'appelant : le bloc ne sait pas ce qu'est une commande (D2).
 */
export interface CardPaymentLabel {
  /** Ex. « LFD · La Folie Coffee boutique · paiement ». */
  readonly description: string;
  /**
   * Les clés de l'appelant (`app`, `channel`, `kind`…). Le bloc les borne aux
   * limites du prestataire et refuse celles qu'il se réserve (`companyId`,
   * `lfd_…`).
   */
  readonly metadata: Readonly<Record<string, string>>;
  /** Absent : aucun client chez le prestataire (un payeur anonyme). */
  readonly payer?: CardPaymentPayer;
}

/**
 * **Le compte nommé par l'appelant, et la société pour qui il encaisse** — le
 * sujet qui n'a pas de compte par défaut (une commande Folie Event, dont
 * l'événement choisit son compte parmi ceux de sa société). Le bloc vérifie le
 * rattachement et les secrets ; l'appelant ne contourne rien en nommant.
 */
export interface NamedCardAccount {
  /** Le nom du compte au registre (`lfc-stripe`). */
  readonly account: string;
  /** La société qui vend : le compte doit lui être rattaché. */
  readonly legalEntityId: string;
}

/** La ligne rattachée. */
export interface AttachedCardPayment {
  readonly paymentId: string;
  readonly providerRef: string;
}

/** Un paiement relu chez son prestataire, pour être réglé (la page de règlement). */
export interface RetrievedCardPayment {
  readonly paymentId: string;
  readonly providerRef: string;
  readonly collection: CardCollection;
  readonly state: CardIntentState;
}

export type { CardCollection, CardIntentState, IntentCancellation as CardPaymentCancellation };

/**
 * Ce que `settleFromProvider` a constaté chez le prestataire, et ce qu'il en
 * a fait :
 * - `settled` — l'intention est encaissée, le chemin du webhook a été rejoué
 *   et la ligne vient de passer payée (le sujet l'a appliqué, ou se savait
 *   déjà réglé) ;
 * - `replayed` — encaissée, mais la ligne l'était déjà : rien n'a bougé ;
 * - `refused_by_subject` — encaissée, la ligne passe payée, mais le sujet n'en
 *   veut pas (une commande annulée) : son remboursement part par le chemin
 *   habituel ;
 * - `pending` — rien de décidé (`awaiting_payment`, `processing`) ;
 * - `closed` — l'intention est annulée, la ligne fermée.
 */
export type CardProviderSettlement =
  "settled" | "replayed" | "refused_by_subject" | "pending" | "closed";

/**
 * **Encaisser par carte** (plan M2, §3.3) — déclaré ET implémenté par
 * `card-payment`, appelé par la passation, la page de règlement, l'abandon,
 * l'expiration et la clôture (lot P0.c2).
 *
 * L'ordre est celui d'aujourd'hui (`order-settlement.ts`) : l'intention est
 * créée HORS transaction (`prepare`), la ligne écrite DANS celle de
 * l'appelant (`attach`), et l'intention annulée au mieux si la transaction
 * échoue (`release`). Le compte est choisi par type de sujet (`default_for`),
 * sauf si l'appelant en nomme un pour sa société (`NamedCardAccount`) ; après
 * `attach`, tout geste suit le compte de la ligne.
 */
export abstract class CardPayments {
  /**
   * Crée l'intention chez le prestataire du compte nommé, ou à défaut de
   * celui de ce type de sujet. 🔴 HORS transaction. `tag` est opaque (`companyId` ou `personal`).
   * `label` est ce que le prestataire montre de l'intention ; un payeur
   * donné y devient un client du compte, créé au premier paiement.
   *
   * @throws {InvalidCardPaymentLabelError} une clé réservée, mal formée, ou trop de clés.
   * @throws {NoCardAccountForSubjectTypeError} aucun compte nommé, ni pour ce type.
   * @throws {CardAccountNotDeclaredError} compte nommé hors du registre.
   * @throws {CardAccountNotLinkedToEntityError} compte nommé non rattaché à la société.
   * @throws {CardAccountNotReadyError} compte nommé sans ses secrets.
   * @throws {CardAccountUnavailableError} compte non configuré.
   * @throws {CardProviderUnavailableError} réponse inexploitable.
   */
  abstract prepare(
    subjectType: string,
    amountCents: number,
    tag: string,
    label: CardPaymentLabel,
    named?: NamedCardAccount,
  ): Promise<CardPaymentPreparation>;

  /**
   * Rattache l'intention préparée au sujet : la ligne naît `pending`, DANS la
   * transaction de l'appelant — elle tombe avec la sienne. `source` est posé
   * par la page d'un lien, et lui seul.
   */
  abstract attach(
    subject: CardSubject,
    prepared: PreparedCardPayment,
    role: SubjectPaymentRole,
    source?: CardPaymentSource,
  ): Promise<AttachedCardPayment>;

  /** La transaction de l'appelant a échoué : annule l'intention, au mieux. Ne lève pas. */
  abstract release(prepared: PreparedCardPayment): Promise<void>;

  /**
   * Relit le paiement chez son prestataire, sur le compte DE LA LIGNE.
   * 🔴 HORS transaction.
   * @throws {CardPaymentNotFoundError} aucun paiement sous cet identifiant.
   */
  abstract retrieve(paymentId: string): Promise<RetrievedCardPayment>;

  /**
   * Annule l'intention chez son prestataire, puis ferme la ligne
   * (`pending | failed → closed`) si c'est fait. 🔴 HORS transaction : il en
   * ouvre une, courte, après l'appel. Ne lève pas pour un cas métier.
   * @throws {CardPaymentNotFoundError} aucun paiement sous cet identifiant.
   */
  abstract cancel(paymentId: string): Promise<IntentCancellation>;

  /**
   * **Vérifier chez le prestataire** (plan S2, §2.7 ; premier pas du
   * « Vérifier » du §6.5 du plan M2) — le rattrapage d'un webhook perdu.
   * 🔴 HORS transaction : relit l'intention sur le compte de la ligne, puis,
   * si elle est encaissée, rejoue DANS une unité de travail le même
   * enregistrement que le webhook (le sujet est appelé avec le rôle de la
   * ligne) ; annulée, ferme la ligne.
   *
   * @throws {CardPaymentNotFoundError} aucun paiement sous cet identifiant.
   * @throws {CardProviderUnavailableError} le prestataire ne répond pas — l'appelant compte l'échec.
   */
  abstract settleFromProvider(paymentId: string): Promise<CardProviderSettlement>;

  /**
   * **Adopte** une intention que la ligne ne connaît pas (créée par l'image
   * d'avant le bloc, §4.6), à l'état que le sujet déclare — dans la
   * transaction de l'appelant, depuis SES commandes. Idempotent : une
   * référence déjà rattachée rend sa ligne. Rend l'identifiant du paiement.
   */
  abstract adopt(
    subject: CardSubject,
    providerRef: string,
    amountCents: number,
    role: SubjectPaymentRole,
    settled: SubjectSettledState,
  ): Promise<string>;
}
