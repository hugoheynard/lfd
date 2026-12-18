import {
  MANDATE_STATUS_LABELS,
  SEPA_SCHEME_LABELS,
  BILLING_RHYTHM_KIND_LABELS,
  GESTURE_REASON_LABELS,
} from '@lfd/contracts';
import {
  COLLECTION_RETURN_KIND_LABELS,
  FREE_CHARGE_NATURES,
  COLLECTION_RETURN_RESOLUTION_LABELS,
  COLLECTION_RETURN_SOURCE_LABELS,
  ORDER_COLLECTION_STATE_LABELS,
  TEST_SEQUENCE_LABELS,
} from '@lfd/backoffice-contracts';

import { domain, type ValueFamily } from './value-domain';

/**
 * **La comptabilité** — l'entité émettrice et les mandats SEPA (famille
 * `accounting` du catalogue des faits).
 */

export const SEPA_SCHEME = domain('schéma SEPA', SEPA_SCHEME_LABELS);

/** Le genre d'un rythme de facturation (plan `plan-rythme-de-facturation.md`). */
export const BILLING_RHYTHM_KIND = domain('rythme de facturation', BILLING_RHYTHM_KIND_LABELS);

/** Comment un payeur au compte règle : `COLLECTION_MEANS` des contrats. */
export const COLLECTION_MEANS = domain('moyen d’encaissement', {
  sepa_debit: 'Prélèvement SEPA',
  bank_transfer: 'Virement bancaire',
  // « au paiement par carte » : la phrase du journal dit « passé au … ».
  card_link: 'Paiement par carte, par lien',
});

/** Comment se facturent les paiements par carte d'un pro : `CARD_GROUPINGS` des contrats. */
export const CARD_GROUPING = domain('facture des paiements par carte', {
  per_order: 'À chaque commande',
  per_period: 'Regroupée',
});

/** La nature d'une demande de paiement libre — le registre des contrats. */
export const FREE_CHARGE_NATURE = domain(
  'nature d’une demande de paiement libre',
  Object.fromEntries(FREE_CHARGE_NATURES.map((entry) => [entry.key, entry.label])),
);

export const MANDATE_STATUS = domain('état d’un mandat', MANDATE_STATUS_LABELS);

/** Pourquoi un brouillon de mandat a été annulé : ce qu'il affirmait a changé. */
export const DRAFT_VOIDING_CAUSE = domain('cause d’annulation d’un brouillon de mandat', {
  bank_account_changed: 'Le RIB a changé',
  mandate_options_changed: 'Les options du mandat ont changé',
  mandate_scheme_changed: 'Le schéma SEPA a changé',
  mandate_defaults_changed: 'Les réglages par défaut des mandats ont changé',
});

/** Pourquoi la preuve signée d'un mandat a été effacée. */
export const PROOF_PURGE_CAUSE = domain('cause d’effacement d’une preuve de mandat', {
  proof_replaced: 'Preuve remplacée',
  draft_voided: 'Brouillon annulé',
});

/** Le niveau de preuve d'une pièce v1 convertie (`le-bloc-invoicing.md`, § 5.1) — un fait passé, relu au journal. */
export const V1_PROOF_LEVEL = domain('preuve d’une conversion de facture', {
  sha: 'Prouvée à l’octet',
  contenu: 'Prouvée par le contenu',
  sans_document: 'Sans document archivé',
});

/**
 * Pourquoi le pointage d'un bon ne vaut plus (`le-pointage-et-les-rattrapages.md`) : retiré à la main, ou tombé tout seul.
 */
export const POINTAGE_RETRACTION_CAUSE = domain('cause du retrait d’un pointage', {
  staff: 'Dépointé à la main',
  adjusted: 'Rattrapé après son pointage',
  settlement_corrected: 'Solde corrigé après son pointage',
});

/** L'état d'encaissement d'une commande (lot de prélèvement figé, 2026-10-05). */
export const ORDER_COLLECTION_STATE = domain(
  'état d’encaissement avant un règlement hors prélèvement',
  {
    due: ORDER_COLLECTION_STATE_LABELS.due,
    excluded: ORDER_COLLECTION_STATE_LABELS.excluded,
  },
);

/** Ce qu'annonce un avis de prélèvement (PA2, 2026-10-08). */
export const COLLECTION_NOTICE_KIND = domain('nature d’un avis de prélèvement', {
  notice: 'Avis',
  correction: 'Rectificatif',
  cancellation: 'Annulation',
  unchanged: 'Avis précédent maintenu',
});

/** D'où vient l'adresse d'un avis de prélèvement — jamais l'adresse elle-même. */
export const NOTICE_RECIPIENT_SOURCE = domain('destinataire d’un avis de prélèvement', {
  billing_contact: 'Contact de facturation',
  owner: 'Détenteur du compte',
});

/** L'issue d'une tentative de la préparation automatique (PA3, 2026-10-08). */
export const AUTOPILOT_OUTCOME = domain('issue de la préparation automatique', {
  constituted: 'Lot préparé',
  nothing_to_collect: 'Rien à prélever',
  not_yet_open: 'Période pas encore prélevable',
  failed: 'Échec',
  missed: 'Passage manqué, lot à préparer à la main',
});

/** L'issue d'un passage automatique de la facture du mois (E4, 2026-10-10). */
export const INVOICE_AUTOPILOT_OUTCOME = domain('issue du passage automatique de la facture', {
  issued: 'Factures émises',
  nothing_to_invoice: 'Rien à facturer',
  not_yet_open: 'Facture par période pas encore en service',
  failed: 'Échec',
});

/** La sorte d'acheteur d'une facture libre (plan-facture-libre.md, 2026-12-12). */
export const MANUAL_INVOICE_BUYER_KIND = domain('sorte d’acheteur', {
  company: 'Client de l’annuaire',
  one_off_business: 'Professionnel saisi sur place',
  one_off_person: 'Particulier',
});

/** Le moyen choisi d'une facture libre (même plan). */
export const MANUAL_INVOICE_SETTLEMENT = domain('moyen de la facture libre', {
  transfer: 'Au virement',
  on_account: 'Au compte',
  offered: 'Offerte',
});

/** L'unité d'un article de la facture libre (même plan, § 2.8). */
export const MANUAL_ARTICLE_UNIT = domain('unité d’un article', {
  H87: 'Pièce',
  KGM: 'Kilogramme',
});

/** Le moyen proposé par défaut à la saisie d'une facture libre (même plan, § 2.6 ter). */
export const MANUAL_DEFAULT_PAYMENT = domain('moyen proposé par défaut', {
  transfer: 'Virement',
  link: 'Lien de paiement',
  on_account: 'Au compte',
  offered: 'Offerte',
});

/** L'envoi des e-mails de la facture libre et du devis d'une entité (même plan, § 2.12 nonies). */
export const MANUAL_NOTICE_SENDING = domain('envoi des e-mails', {
  automatic: 'Automatique',
  manual: 'Manuel',
});

/** L'étendue de l'avoir d'une facture libre (même plan, § 2.6 bis). */
export const MANUAL_CREDIT_NOTE_SCOPE = domain('étendue de l’avoir', {
  total: 'Total',
  partial: 'Partiel',
});

/** La sorte d'une pièce émise dont le PDF Factur-X est rendu ou en échec (E3b, 2026-10-08). */
export const ISSUED_PIECE_KIND = domain('sorte de pièce émise', {
  invoice: 'Facture',
  credit_note: 'Avoir',
});

/** Ce que dit la banque d'une ligne revenue (retours bancaires, R5a, 2026-10-09). */
export const COLLECTION_RETURN_KIND = domain(
  'genre d’un retour bancaire',
  COLLECTION_RETURN_KIND_LABELS,
);

/** D'où vient la saisie d'un retour bancaire. */
export const COLLECTION_RETURN_SOURCE = domain(
  'source d’un retour bancaire',
  COLLECTION_RETURN_SOURCE_LABELS,
);

/** Ce que le staff a fait d'un retour bancaire. */
export const COLLECTION_RETURN_RESOLUTION = domain('suite d’un retour bancaire', {
  represented: COLLECTION_RETURN_RESOLUTION_LABELS.represented,
  settled_otherwise: COLLECTION_RETURN_RESOLUTION_LABELS.settled_otherwise,
  written_off: COLLECTION_RETURN_RESOLUTION_LABELS.written_off,
});

/** Comment le bon d'une commande annulée a été rendu (`loyalty.voucher_reinstated`, lot C3b). */
const VOUCHER_REINSTATEMENT = domain('restitution d’un bon de fidélité', {
  returned: 'Rendu tel quel',
  merged: 'Rendu, reliquat refondu dedans',
});

/** La séquence d'un prélèvement d'essai (`collection.test_generated`). */
export const TEST_SEQUENCE = domain('séquence d’un prélèvement d’essai', TEST_SEQUENCE_LABELS);

/** Pourquoi la banque connaît un compte sans notre fichier (doc `prerequis-export-ribs.md` § 2.6). */
const KNOWN_BANK_ACCOUNT_REASON = domain('raison d’un compte connu de la banque', {
  entered_in_cenet: 'Saisi à la main dans CENET',
  reported_by_bank: 'Signalé comme déjà connu par la banque',
});

const BATCH_ATTESTATION_KIND = domain('attestation d’un lot de prélèvement', {
  audit_reviewed: 'Contrôle CSV relu',
  remittance_signed: 'Remise signée sur CENET',
  psr_read: 'Comptes rendus PSR lus',
});

/** Le geste d'une proposition de rattrapage (validation à deux, `le-pointage-et-les-rattrapages.md`). */
export const ADJUSTMENT_PROPOSAL_GESTURE = domain('rattrapage proposé', {
  observed_cancellation: 'Annulation constatée',
  delivered_correction: 'Livré corrigé',
  supplement: 'Article en plus',
  substitution: 'Article remplacé',
  delivered_review: 'Revue du bon remis',
});

/**
 * Pourquoi l'auteur a validé son propre rattrapage
 * (`accounting_adjustment_proposal.approved`, champ `selfApprovalGround`).
 */
export const SELF_APPROVAL_GROUND = domain('motif d’une validation par son auteur', {
  granted_right: 'Il tient le droit de valider ses propres rattrapages',
  four_eyes_off: 'Validation à quatre yeux éteinte',
});

/**
 * Pourquoi l'écart n'a pas été saisi au départ — le motif d'un livré corrigé
 * (`order.delivered_corrected`), d'un complément (`order.supplement_recorded`)
 * et d'une ligne d'une revue du bon remis : la revue écrit les siens partout,
 * motifs de qualité, de production et de préparation compris.
 */
export const DELIVERED_ADJUSTMENT_REASON = domain('motif d’un rattrapage du livré', {
  quality_rejected_before_departure: 'Qualité non conforme, retiré avant départ',
  quality_refused_at_delivery: 'Refusé par le client à la livraison (qualité)',
  damaged_in_transit: 'Abîmé pendant le transport',
  incomplete_batch: 'Fournée incomplète',
  shortfall_not_declared: 'Manque non déclaré au départ',
  preparation_error: 'Erreur de préparation',
  substitution_not_declared: 'Article remplacé non saisi',
  surplus_not_declared: 'Article en plus non saisi',
  other: 'Autre',
});

/**
 * La part d'une ligne qui porte un motif propre dans une revue du bon remis
 * (`accounting_adjustment_proposal.approved`, champ `lineReasons`).
 */
export const DELIVERED_REVIEW_LINE_PART = domain('ligne d’une revue du bon remis', {
  correction: 'Livré corrigé',
  replacement: 'Remplacement',
  extra: 'Article en plus',
});

/** La sorte d'un complément constaté après coup (`order.supplement_recorded`, § 35). */
export const SUPPLEMENT_KIND = domain('sorte d’un complément', {
  supplement: 'Article en plus',
  substitution: 'Article remplacé',
  gesture: 'Geste commercial',
});

/** La forme d'un geste commercial (`order.gestures_changed`, `order.gesture_recorded`). */
export const GESTURE_MODE = domain('forme d’un geste commercial', {
  offered: 'Offert',
  percent: 'Pourcentage',
  unit_price: 'Prix par article',
});

/** Le motif interne d'un geste commercial (mêmes faits). */
export const GESTURE_REASON = domain('motif d’un geste commercial', GESTURE_REASON_LABELS);

/** Le prix choisi d'un remplacement (`order.supplement_recorded`, plan du prix du remplacement). */
export const SUBSTITUTION_PRICING = domain('prix d’un remplacement', {
  as_ordered: 'Au prix de l’article d’origine',
  replacement: 'Au prix de l’article de remplacement',
  legacy_ceiling: 'Plafonné au prix de l’article remplacé',
});

export const ACCOUNTING_VALUES: ValueFamily = {
  enums: [
    VOUCHER_REINSTATEMENT,
    SEPA_SCHEME,
    BILLING_RHYTHM_KIND,
    COLLECTION_MEANS,
    CARD_GROUPING,
    MANDATE_STATUS,
    FREE_CHARGE_NATURE,
    DRAFT_VOIDING_CAUSE,
    PROOF_PURGE_CAUSE,
    ORDER_COLLECTION_STATE,
    COLLECTION_NOTICE_KIND,
    NOTICE_RECIPIENT_SOURCE,
    AUTOPILOT_OUTCOME,
    INVOICE_AUTOPILOT_OUTCOME,
    ISSUED_PIECE_KIND,
    MANUAL_INVOICE_BUYER_KIND,
    MANUAL_INVOICE_SETTLEMENT,
    MANUAL_CREDIT_NOTE_SCOPE,
    MANUAL_ARTICLE_UNIT,
    MANUAL_DEFAULT_PAYMENT,
    MANUAL_NOTICE_SENDING,
    COLLECTION_RETURN_KIND,
    COLLECTION_RETURN_SOURCE,
    COLLECTION_RETURN_RESOLUTION,
    TEST_SEQUENCE,
    KNOWN_BANK_ACCOUNT_REASON,
    BATCH_ATTESTATION_KIND,
    POINTAGE_RETRACTION_CAUSE,
    V1_PROOF_LEVEL,
    ADJUSTMENT_PROPOSAL_GESTURE,
    SELF_APPROVAL_GROUND,
    DELIVERED_ADJUSTMENT_REASON,
    DELIVERED_REVIEW_LINE_PART,
    SUPPLEMENT_KIND,
    GESTURE_MODE,
    GESTURE_REASON,
    SUBSTITUTION_PRICING,
  ],
};
