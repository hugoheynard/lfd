import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les **faits de la comptabilité** sur une entité émettrice : ses réglages de
 * facturation et de prélèvement, les modes de ses payeurs, les virements
 * reçus. Ceux de la société elle-même (identité, compte créancier) sont
 * publiés par le bloc `legal-entities`, sous le même sujet `legal_entity`.
 *
 * Tous partent par `publishTraced` : chacun de ces réglages finit imprimé sur
 * un document opposable, ou décide quand et comment l'argent arrive.
 */
export const ACCOUNTING_FACTS = {
  /** Le délai annoncé entre pré-notification et débit est renégocié. */
  preNotificationChanged: "legal_entity.pre_notification_changed",
  /** Le calendrier de prélèvement : délai de constitution, échéance N, cut-off de dépôt. */
  collectionScheduleChanged: "legal_entity.collection_schedule_changed",
  /** Les plafonds de la banque pour un schéma : unitaire, par remise, mensuel (PL1). */
  bankCollectionLimitsSet: "legal_entity.bank_collection_limits_set",
  /**
   * Les dates d'un mode de facturation sont programmées à la prochaine clôture
   * de ce mode, ou un programmé est annulé (plan `plan-rythme-de-facturation.md`,
   * §16.6-7). Remplace `legal_entity.billing_rhythm_changed`, retiré en M1.
   */
  billingModeDatesChanged: "legal_entity.billing_mode_dates_changed",
  /** Le mode de facturation d'un payeur est programmé, ou annulé (§16.6-7). */
  payerBillingModeChanged: "payer.billing_mode_changed",
  payerCollectionMeansChanged: "payer.collection_means_changed",
  /**
   * La facture des paiements par carte d'un payeur — par commande ou
   * regroupée — est programmée, ou posée immédiatement ; ou un programmé
   * est annulé (`plan-facture-carte-regroupee.md`, § 3.2).
   */
  payerCardInvoicingChanged: "payer.card_invoicing_changed",
  payerCardInvoicingCancelled: "payer.card_invoicing_cancelled",
  /** La facture regroupée d'un payeur n'est pas partie à sa clôture (§ 8.3). */
  payerCardGroupedInvoiceBlocked: "payer.card_grouped_invoice_blocked",
  /** Le code comptable d'un payeur est validé, et figé. */
  payerLedgerCodeAssigned: "payer.ledger_code_assigned",
  /** Un fichier de l'export comptable est généré, pour toujours. */
  ledgerExportCreated: "ledger_export.created",
  /** Un virement reçu règle des factures au virement (V7). */
  bankTransferReceived: "bank_transfer.received",
  /** La constitution automatique est activée — des lots partiront sans clic. */
  autoCollectionEnabled: "legal_entity.auto_collection_enabled",
  autoCollectionDisabled: "legal_entity.auto_collection_disabled",
  /** La procédure simplifiée : télécharger le fichier vaut alors envoi. */
  simplifiedCollectionEnabled: "legal_entity.simplified_collection_enabled",
  simplifiedCollectionDisabled: "legal_entity.simplified_collection_disabled",
  /** L'émission automatique des factures est allumée — des factures partiront sans clic. */
  autoInvoicingEnabled: "legal_entity.auto_invoicing_enabled",
  autoInvoicingDisabled: "legal_entity.auto_invoicing_disabled",
  /**
   * Le schéma des mandats à venir bascule — CORE ↔ interentreprises. Les
   * brouillons de l'entité deviennent caducs dans la même transaction ; les
   * actifs gardent le leur.
   */
  mandateSchemeChanged: "legal_entity.mandate_scheme_changed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Les faits du lot de prélèvement figé (plan `lot-de-prelevement-fige.md`). */
export const COLLECTION_FACT_TYPES = {
  batchConstituted: "collection.batch_constituted",
  batchCancelled: "collection.batch_cancelled",
  batchDeposited: "collection.batch_deposited",
  /** Déposé, puis son fichier entier refusé par la banque (PSR1, 2026-10-23). */
  batchRejectedByBank: "collection.batch_rejected_by_bank",
  /** Dit envoyé, puis déclaré jamais parti : rien n'a été prélevé. */
  batchNeverSent: "collection.batch_never_sent",
  /** Le fichier de remise — fait d'IBAN en clair — a été servi (2026-10-23). */
  batchDownloaded: "collection.batch_downloaded",
  orderSettledOtherwise: "collection.order_settled_otherwise",
  invoiceSettledOtherwise: "collection.invoice_settled_otherwise",
  noticeQueued: "collection.notice_queued",
  noticeUnsendable: "collection.notice_unsendable",
  noticeSent: "collection.notice_sent",
  noticeFailed: "collection.notice_failed",
  autopilotRan: "collection.autopilot_ran",
  /** La banque a rejeté ou retourné une ligne (plan `retours-bancaires.md`). */
  returned: "collection.returned",
  returnResolved: "collection.return_resolved",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits de l'export des mandats pour la banque (plan
 * `export-des-mandats-pour-la-banque.md`). Sujet : l'entité
 * émettrice ; charge : le nombre de mandats. JAMAIS un IBAN ni une RUM.
 */
export const MANDATE_BANK_EXPORT_FACT_TYPES = {
  created: "mandate_bank_export.created",
  imported: "mandate_bank_export.imported",
  /** Le fichier — fait d'IBAN en clair — a été servi (R8, `prerequis-export-ribs.md`). */
  downloaded: "mandate_bank_export.downloaded",
  abandoned: "mandate_bank_export.abandoned",
  /** Le compte rendu CENET d'un export déposé, ligne par ligne (Hugo, 2026-10-23). */
  reportedKnown: "mandate_bank_export.mandate_reported_known",
  rejected: "mandate_bank_export.mandate_rejected",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits de l'export des comptes destinataires (doc
 * `prerequis-export-ribs.md` § 2.3, § 2.6). Sujet : l'entité depuis laquelle
 * le geste est fait ; charge : un nombre de comptes, ou la société d'un
 * compte. JAMAIS un IBAN. Le téléchargement est un fait à lui : le fichier
 * n'est fait QUE d'IBAN en clair.
 */
export const ACCOUNT_BANK_EXPORT_FACT_TYPES = {
  created: "account_bank_export.created",
  downloaded: "account_bank_export.downloaded",
  imported: "account_bank_export.imported",
  abandoned: "account_bank_export.abandoned",
  knownDeclared: "account_bank_export.account_known_declared",
  /** Le compte rendu CENET d'un export déposé, ligne par ligne (Hugo, 2026-10-23). */
  reportedKnown: "account_bank_export.account_reported_known",
  rejected: "account_bank_export.account_rejected",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits du prélèvement d'essai et de nos établissements (plan
 * `prelevement-sepa.md` § 7 bis). Sujet : la société ; JAMAIS un IBAN ni une RUM.
 */
export const COLLECTION_TEST_FACT_TYPES = {
  establishmentDeclared: "collection.own_establishment_declared",
  establishmentWithdrawn: "collection.own_establishment_withdrawn",
  generated: "collection.test_generated",
  refunded: "collection.test_refunded",
  returned: "collection.test_returned",
  /** Le RIB d'un établissement sorti pour la banque depuis l'essai (2026-10-26). */
  bankAccountExported: "collection.test_bank_account_exported",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits de l'arrêté de facturation (plan
 * `le-prelevement-suit-la-facture.md`) : émis avec la constitution
 * du lot, annulé avec lui.
 */
export const BILLING_STATEMENT_FACT_TYPES = {
  issued: "billing_statement.issued",
  cancelled: "billing_statement.cancelled",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits de la facture que l'application publie : « prévenu » et « non
 * prévenu » disent l'e-mail parti, « renvoyé » le geste du staff ; le passage
 * automatique. L'émission, le rendu et le dépôt sur Chorus sont au bloc
 * `invoicing`.
 */
export const INVOICE_FACT_TYPES = {
  noticeSent: "invoice.notice_sent",
  noticeFailed: "invoice.notice_failed",
  noticeResent: "invoice.notice_resent",
  /** Le passage automatique a tenté le mois — son issue, jamais avalée. */
  autopilotRan: "invoice.autopilot_ran",
  /** Un payeur n'est pas facturé ce mois-ci : la raison, jamais un montant. */
  signalled: "invoice.signalled",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits de l'attestation « Retours contrôlés » (plan
 * `plan-page-procedure-de-prelevement.md` § 1.2, P3). Sujet : l'entité ;
 * charge : le jour (et la raison d'un retrait). Jamais un IBAN.
 */
export const BANK_RETURN_CHECK_FACT_TYPES = {
  attested: "bank_return_check.attested",
  withdrawn: "bank_return_check.withdrawn",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits des attestations d'un lot — « Contrôle CSV relu », « Remise
 * signée sur CENET », « Accusés PSR lus » (plan
 * `plan-page-procedure-de-prelevement.md` § 1.2, P3). Sujet : l'entité ;
 * charge : le lot nommé, la sorte (et la raison d'un retrait). Jamais un IBAN.
 */
export const BATCH_ATTESTATION_FACT_TYPES = {
  attested: "collection_batch_attestation.attested",
  withdrawn: "collection_batch_attestation.withdrawn",
} as const satisfies Readonly<Record<string, JournalFactType>>;
