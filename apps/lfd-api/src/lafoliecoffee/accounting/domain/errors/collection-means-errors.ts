import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import {
  COLLECTION_MEANS_LABELS,
  COLLECTION_MEANS_REASON_MAX,
  type CollectionMeans,
} from "../value-objects/collection-means.js";
import { parisLongDay } from "./collection-errors.js";

/** Un changement de moyen se motive : le journal le garde pour qui relira. */
export class CollectionMeansReasonRequiredError extends DomainError {
  constructor() {
    super(
      "accounting.collection_means.reason_required",
      `Le motif du changement de moyen d'encaissement est obligatoire : dites en une phrase ` +
        `pourquoi le client change (sa demande, un retour, un accord).`,
    );
  }
}

/** Un motif trop long : une phrase, pas une note. */
export class CollectionMeansReasonTooLongError extends DomainError {
  constructor(readonly length: number) {
    super(
      "accounting.collection_means.reason_too_long",
      `Le motif fait ${String(length)} caractères : ${String(COLLECTION_MEANS_REASON_MAX)} au plus. ` +
        `Raccourcissez-le.`,
    );
  }
}

/** **Un seul changement de moyen à la fois** : le programmé n'a pas pris effet. */
export class CollectionMeansChangePendingError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly means: CollectionMeans,
    readonly effectiveAt: Date,
  ) {
    super(
      "accounting.collection_means.change_pending",
      `« ${payerName} » passe déjà au ${COLLECTION_MEANS_LABELS[means]} le ` +
        `${parisLongDay(effectiveAt)} à 00h00 (heure de Paris). Un seul changement à la fois : ` +
        `attendez cette date, ou annulez d'abord le changement programmé.`,
    );
  }
}

/** Aucun changement de moyen programmé à annuler. */
export class NoScheduledCollectionMeansError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.nothing_scheduled",
      `Aucun changement de moyen d'encaissement n'est programmé pour « ${payerName} » : il n'y a ` +
        `rien à annuler. Un changement qui a déjà pris effet ne s'annule pas ; programmez-en un nouveau.`,
    );
  }
}

/**
 * **Pas de changement de moyen pendant un retour bancaire** (V10) : changer
 * de moyen arrête ou démarre un prélèvement, et le retour doit d'abord être
 * décidé.
 */
export class CollectionMeansReturnPendingError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.return_pending",
      `« ${payerName} » a un retour bancaire en cours : le moyen d'encaissement ne change pas tant ` +
        `qu'il n'est pas décidé. Décidez d'abord le retour (représenter, régler autrement ou passer ` +
        `en perte) dans « Retours bancaires », puis changez le moyen.`,
    );
  }
}

/**
 * **Le moyen ne se pose que sur un payeur** (V1) : ce site est facturé chez un
 * autre, dont le moyen vaut pour lui.
 */
export class NotACollectionMeansPayerError extends BusinessError {
  constructor(
    readonly siteName: string,
    readonly payerName: string,
  ) {
    super(
      "accounting.collection_means.not_a_payer",
      `« ${siteName} » est facturé chez « ${payerName} » : ses commandes se règlent par le moyen ` +
        `de « ${payerName} ». Changez le moyen sur « ${payerName} », ou détachez d'abord le site ` +
        `pour qu'il règle seul.`,
    );
  }
}

/**
 * Plusieurs entités émettrices en service ne règlent pas ce client de la même
 * façon : l'espace client ne choisit pas laquelle dire.
 */
export class SeveralClientCollectionMeansError extends BusinessError {
  constructor(readonly count: number) {
    super(
      "accounting.collection_means.several_issuers",
      `${String(count)} entités émettrices sont en service et ne règlent pas ce compte de la même ` +
        `façon (prélèvement chez l'une, virement chez l'autre) : l'espace client ne peut pas dire ` +
        `comment il paie. Aligner le moyen d'encaissement du compte sur chaque entité.`,
    );
  }
}

/**
 * **Un organisme public ne se prélève pas** : il règle par virement, sur
 * mandat administratif. Le prélèvement lui est refusé à l'écriture.
 */
export class PublicPayerDirectDebitRefusedError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.public_payer_direct_debit",
      `« ${payerName} » est un organisme public : il règle par virement, jamais par prélèvement. ` +
        `Laissez le virement comme moyen d'encaissement.`,
    );
  }
}

/**
 * **Le virement d'un organisme public ne s'annule pas** : l'annuler le
 * rendrait au prélèvement, qu'il ne peut pas recevoir.
 */
export class PublicPayerMeansCancelRefusedError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.public_payer_cancel",
      `« ${payerName} » est un organisme public : il règle par virement, et son moyen ` +
        `d'encaissement ne s'annule pas. Il n'y a rien à faire.`,
    );
  }
}

/**
 * **Un compte ouvert au comptoir règle par virement** tant que le commerce ne
 * l'a pas converti (`plan-comptes-du-comptoir.md`, § 3.2) : il n'a ni RIB ni
 * mandat, et un prélèvement n'aurait rien sur quoi tirer.
 */
export class CounterPayerDirectDebitRefusedError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.counter_payer_direct_debit",
      `« ${payerName} » a été ouvert au comptoir : il règle par virement tant qu'il n'est pas ` +
        `converti. Convertissez d'abord le compte depuis sa fiche, puis posez le prélèvement ` +
        `une fois le mandat signé.`,
    );
  }
}

/**
 * **La carte par lien règle une facture de période** : elle ne se choisit que
 * pour un payeur au compte. Choisie avant que le crédit soit accordé, elle
 * n'aurait aucune facture à régler (décidé par Hugo le 2026-12-18).
 */
export class CardLinkWithoutAccountTermsError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.card_link_without_account_terms",
      `« ${payerName} » ne commande pas au compte : la carte par lien règle une facture de ` +
        `période, il n'en reçoit pas. Accordez d'abord le paiement au compte sur sa fiche ` +
        `(conditions de paiement), puis choisissez la carte par lien.`,
    );
  }
}

/**
 * **Un organisme public ne règle pas par carte** : il paie par mandat
 * administratif, sur Chorus (décidé par Hugo le 2026-12-18).
 */
export class PublicPayerCardLinkRefusedError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.public_payer_card_link",
      `« ${payerName} » est un organisme public : il règle par virement sur mandat ` +
        `administratif, jamais par carte. Laissez le virement comme moyen d'encaissement.`,
    );
  }
}

/** Un autre moyen est déjà choisi : le changer est un geste de la comptabilité. */
export class CollectionMeansAlreadyChosenError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly means: CollectionMeans,
  ) {
    super(
      "accounting.collection_means.already_chosen",
      `« ${payerName} » règle déjà par ${COLLECTION_MEANS_LABELS[means]}. Reprenez ce moyen, ou ` +
        `demandez à la comptabilité de le changer sur sa fiche, avec un motif.`,
    );
  }
}

/**
 * **Ce premier choix revient à la comptabilité** (décidé par Hugo le
 * 2026-12-22) : le client a déjà commandé au compte, ou un mandat signé le
 * prélève. Sans ce refus, retirer l'accord puis le rendre au virement
 * arrêterait un prélèvement sans le droit de le faire.
 */
export class FirstMeansNeedsAccountingError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly means: CollectionMeans,
  ) {
    super(
      "accounting.collection_means.first_choice_needs_accounting",
      `« ${payerName} » a déjà commandé au compte ou a un mandat signé : le passer au moyen ` +
        `« ${COLLECTION_MEANS_LABELS[means]} » revient à la comptabilité. Choisissez le ` +
        `prélèvement, ou demandez-lui de poser le moyen d'abord.`,
    );
  }
}

/** On n'accorde pas le paiement au compte sans dire comment le client règle. */
export class CollectionMeansRequiredError extends DomainError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.required",
      `Dites comment « ${payerName} » réglera ses factures — prélèvement, virement ou carte par ` +
        `lien — pour lui accorder le paiement au compte. Si l'écran ne le demande pas, ` +
        `rechargez la page.`,
    );
  }
}

/** Sans entité émettrice en service, personne n'émettrait la facture du compte. */
export class NoIssuerForAccountPaymentError extends BusinessError {
  constructor() {
    super(
      "accounting.collection_means.no_issuer",
      `Aucune entité émettrice n'est en service : personne ne facturerait ce client. Déclarez-en ` +
        `une dans Comptabilité › Entités juridiques, puis accordez le paiement au compte.`,
    );
  }
}

/** Le moyen se confirme pour un client au compte ; sinon, il se choisit en accordant. */
export class CollectionMeansWithoutAccountTermsError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.collection_means.not_on_account",
      `« ${payerName} » ne commande pas au compte : son moyen se choisit en lui accordant le ` +
        `paiement au compte, sur sa fiche.`,
    );
  }
}
