import { z } from "zod";

import type { BillingRhythmKind } from "@lfd/contracts";

/**
 * **Les lots de prélèvement figés**, tels que l'écran du cycle les lit (plan
 * `documentation/comptabilite/prelevement/lot-de-prelevement-fige.md`).
 * Montants en centimes.
 */

/**
 * `rejected_by_bank` : déposé, puis son fichier entier refusé par la banque
 * (accusé PSR1) — terminal, pas plus vivant qu'un lot annulé (plan
 * `documentation/comptabilite/prelevement/procedure-de-prelevement.md` § 4.1 bis).
 */
export type CollectionBatchStatusView =
  "constituted" | "deposited" | "cancelled" | "rejected_by_bank";

export const COLLECTION_BATCH_STATUS_LABELS: Readonly<Record<CollectionBatchStatusView, string>> = {
  constituted: "Constitué — à déposer",
  deposited: "Déposé",
  cancelled: "Annulé",
  rejected_by_bank: "Rejeté par la banque",
};

/** Le rejet déclaré du fichier d'un lot : quand, pourquoi, par qui. */
export interface CollectionBatchRejectionView {
  /** ISO. */
  readonly at: string;
  /** Le motif recopié de l'accusé de la banque. */
  readonly reason: string;
  /** Prénom et nom de la fiche staff ; `null` si l'annuaire ne la connaît plus. */
  readonly byName: string | null;
}

/** `POST …/batches/:id/rejected-by-bank` — l'attestation et le motif. */
export const rejectBatchByBankPayloadSchema = z.object({
  /** « La banque a rejeté ce fichier (accusé PSR1) — la remise n'a pas été signée. » */
  attested: z.literal(true),
  reason: z.string(),
});
export type RejectBatchByBankPayload = z.infer<typeof rejectBatchByBankPayloadSchema>;

export type CollectionExclusionReasonView =
  | "no_mandate"
  | "payer_detached"
  | "one_off_consumed"
  | "ambiguous_creditor"
  | "unbillable"
  | "invoice_split"
  | "in_house_payer";

/** Ce que l'écran dit d'une raison d'exclusion — et le geste de sortie. */
export const COLLECTION_EXCLUSION_REASON_LABELS: Readonly<
  Record<CollectionExclusionReasonView, string>
> = {
  no_mandate: "Sans mandat prélevable — faire signer le mandat, ou régler autrement",
  payer_detached: "Le site ne suit plus son payeur — le rattacher, ou régler autrement",
  one_off_consumed: "Mandat ponctuel déjà prélevé — un nouveau mandat est nécessaire",
  ambiguous_creditor: "Deux mandats actifs chez deux entités — en révoquer un",
  unbillable:
    "Non facturable — bon incohérent ou sans taux de TVA : le signaler à l'équipe technique, ou régler autrement",
  in_house_payer:
    "Un de nos restaurants — il ne se prélève pas : « Réglée autrement » la retire de la liste",
  invoice_split:
    "Sa facture tomberait sur plusieurs mandats — une facture ne se prélève pas en morceaux : régler autrement, ou ne garder qu'un mandat",
};

/** L'état d'encaissement d'une commande — `due` quand aucun lot ne l'a vue. */
export type OrderCollectionStateView =
  | "due"
  | "batched"
  | "excluded"
  | "collected"
  | "settled_otherwise"
  /** Sa ligne est revenue de la banque (plan `retours-bancaires.md`). */
  | "returned"
  | "written_off"
  /** Sa commande a été annulée par l'équipe (lot C5) : la ligne est fermée. */
  | "cancelled"
  /** Sa facture est réglée par un virement reçu (virement, V7). */
  | "settled_by_transfer"
  /**
   * Son montant facturable est nul : rien à prélever ni à régler, état
   * terminal (`commandes-a-zero-et-offertes.md`, § 3). Les fronts le
   * lisent avant que l'API ne l'envoie (§ 0 : étendre, puis servir).
   */
  | "nothing_due";

export const ORDER_COLLECTION_STATE_LABELS: Readonly<Record<OrderCollectionStateView, string>> = {
  due: "À prélever",
  batched: "Dans un lot",
  excluded: "Écartée",
  collected: "Prélevée",
  settled_otherwise: "Réglée autrement",
  returned: "Rejetée par la banque",
  written_off: "Passée en perte",
  cancelled: "Commande annulée",
  settled_by_transfer: "Réglée par virement",
  nothing_due: "Rien à régler",
};

/**
 * L'état de l'avis de prélèvement d'une ligne (plan
 * `documentation/comptabilite/prelevement/prelevement-automatique.md`, PA2).
 * `queued` = mis en file, PAS envoyé ; `unsendable` = ni contact de
 * facturation ni détenteur avec une adresse — rien n'est parti.
 */
export type CollectionNoticeStatusView = "queued" | "sent" | "failed" | "unsendable";

/**
 * Ce que l'avis annonce : un premier avis, un rectificatif (montant, date ou
 * RUM changés depuis un avis parti d'un lot annulé), une annulation (le payeur
 * n'est plus prélevé), ou `unchanged` — l'avis parti tient toujours, rien n'est
 * renvoyé.
 */
export type CollectionNoticeKindView = "notice" | "correction" | "cancellation" | "unchanged";

/** L'avis d'une ligne de débit. */
export interface CollectionLineNoticeView {
  readonly kind: CollectionNoticeKindView;
  readonly status: CollectionNoticeStatusView;
  /** `null` quand l'avis n'est pas envoyable. */
  readonly recipientEmail: string | null;
  /** ISO — l'envoi accepté par le fournisseur ; `null` tant qu'il ne l'est pas. */
  readonly sentAt: string | null;
  /** Le refus du fournisseur, tel quel ; `null` hors échec. */
  readonly failure: string | null;
}

/**
 * Ce qu'une ligne prélève d'un cycle ANTÉRIEUR à celui de son lot : un lot
 * reprend tout ce qui reste à prélever, et l'écran doit le montrer avant le
 * dépôt.
 */
export interface CollectionLineEarlierCycleView {
  /** « du 1er au 30 novembre 2026 » — les périodes de ses factures d'une clôture passée. */
  readonly invoicePeriodLabels: readonly string[];
  /**
   * Les commandes d'un cycle passé prélevées SANS facture (une ligne
   * d'arrêté, d'avant la facture du mois) ; `0` pour une ligne de factures.
   */
  readonly uninvoicedOrderCount: number;
}

/**
 * Une ligne de débit du lot, telle que l'écran la lit (plan
 * `documentation/comptabilite/facturation/le-prelevement-suit-la-facture.md`).
 */
export interface CollectionBatchLineView {
  readonly rank: number;
  readonly debtorName: string;
  /** Ce que la ligne prélève — le total de son arrêté (F2), ou de ses factures (E4). */
  readonly amountCents: number;
  /** Σ des bons ; `null` pour une ligne d'un lot constitué avant F2. */
  readonly ordersTotalCents: number | null;
  /** Ses factures libres, que l'écart ne compte pas. Absent d'une réponse d'avant ce champ. */
  readonly manualInvoicesCents?: number;
  /**
   * L'arrêté de facturation de la ligne ; `null` pour un lot constitué avant
   * F3 — « lot d'avant l'arrêté de facturation », jamais zéro.
   */
  readonly billingStatementId: string | null;
  /**
   * Les factures émises que la ligne encaisse, par numéro (plan
   * `facture-emise.md`) — vide pour une ligne d'arrêté.
   * Une ligne a l'un ou l'autre, jamais les deux.
   */
  readonly invoiceNumbers: readonly string[];
  /** Ce qui vient d'un autre cycle ; `null` : rien. Absent d'une réponse d'avant ce champ. */
  readonly earlierCycle?: CollectionLineEarlierCycleView | null;
  /** `null` pour un lot constitué avant les avis (PA2, 2026-10-08) : il ne se dépose pas. */
  readonly notice: CollectionLineNoticeView | null;
}

/** L'auteur d'un lot — un genre, pas une personne. */
export type CollectionBatchAuthorView = "staff" | "system";

export interface CollectionBatchView {
  readonly id: string;
  /** Ses factures libres. Absent d'une réponse d'avant ce champ. */
  readonly manualInvoiceCount?: number;
  /**
   * Ses factures libres dont l'e-mail attend encore, lot à déposer seulement :
   * un client ne doit pas être débité d'une facture qu'il n'a pas reçue.
   */
  readonly unsentInvoiceNumbers?: readonly string[];
  readonly scheme: "CORE" | "B2B";
  /** ISO — inclusif. */
  readonly cycleStartsAt: string;
  /** ISO — exclusif. */
  readonly cycleClosesAt: string;
  /**
   * « du 1er au 4 octobre 2026 » — `[cycleStartsAt, cycleClosesAt[` en jours
   * de Paris, dernier jour inclus, écrit par le serveur (`periodLabelOf`) :
   * l'écran ne le recalcule pas (M4c).
   */
  readonly periodLabel: string;
  /**
   * Les modes des clients que ce lot prélève, mensuel d'abord (Hugo,
   * 2026-10-12) : pour chaque facture, celui sous lequel son payeur a clos
   * SA période — une facture mensuelle rattrapée par le lot d'un lundi y
   * compte en mensuel. Une ligne d'arrêté compte au mode du payeur à la
   * clôture du lot. L'écran les dit quand il y en a plusieurs.
   */
  readonly payerModes: readonly BillingRhythmKind[];
  readonly status: CollectionBatchStatusView;
  readonly constitutedAt: string;
  /**
   * Qui l'a préparé : la comptabilité (`staff`), ou la constitution
   * automatique (`system`, plan `prelevement-automatique.md`, PA3).
   * L'écran dit « préparé automatiquement » ; aucune fiche n'est nommée.
   */
  readonly constitutedBy: CollectionBatchAuthorView;
  readonly depositedAt: string | null;
  readonly cancelledAt: string | null;
  /** Posé ssi `rejected_by_bank`. */
  readonly rejection: CollectionBatchRejectionView | null;
  /**
   * Le dernier téléchargement du fichier ; `null` = jamais téléchargé, et
   * « J'ai déposé le fichier dans CENET » reste fermé (409 au serveur).
   */
  readonly lastDownloadedAt: string | null;
  readonly lineCount: number;
  readonly orderCount: number;
  readonly totalCents: number;
  /** Q2 : non vide = le lot ne se dépose pas, et l'écran les nomme en tête. */
  readonly unmandatedCompanies: readonly string[];
  readonly depositable: boolean;
  /**
   * L'échéance FIGÉE à la constitution (`AAAA-MM-JJ`) — celle du fichier.
   * `null` pour un lot constitué avant le 2026-10-08 (plan
   * `prelevement-automatique.md`, PA1) : on n'invente pas sa valeur, le
   * XML stocké fait foi.
   */
  readonly requestedCollectionDay: string | null;
  /**
   * L'échéance que le calendrier donnait (clôture + N, TARGET2) quand elle
   * diffère de `requestedCollectionDay` : la constitution tardive l'a
   * repoussée pour tenir le délai de pré-notification (D4). `null` sinon.
   */
  readonly postponedFromDay: string | null;
  /**
   * La date limite de dépôt de cette échéance, au cut-off ACTUEL de l'entité ;
   * `null` si l'échéance n'est pas figée ou si le cut-off est à renseigner.
   */
  readonly depositDeadline: { readonly day: string; readonly time: string } | null;
  /** Dans l'ordre des rangs. */
  readonly lines: readonly CollectionBatchLineView[];
}

export interface CollectionExclusionView {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly companyName: string;
  readonly placedAt: string;
  readonly amountCents: number;
  readonly reason: CollectionExclusionReasonView;
}

/** Une facture libre écartée du prélèvement : elle n'a pas de bon à nommer. */
export interface CollectionInvoiceExclusionView {
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  readonly companyName: string;
  /** ISO. */
  readonly issuedAt: string;
  readonly amountCents: number;
  readonly reason: CollectionExclusionReasonView;
}

export interface CollectionCycleView {
  readonly batches: readonly CollectionBatchView[];
  readonly exclusions: readonly CollectionExclusionView[];
  /** Absent d'une réponse d'avant ce champ. */
  readonly invoiceExclusions?: readonly CollectionInvoiceExclusionView[];
}

/** `POST …/batches` — la constitution rend les lots créés. */
export interface ConstitutedBatchesView {
  readonly batchIds: readonly string[];
}

/** « Réglée autrement » : la note dit comment. La FORME seulement. */
export const settleOrderOtherwisePayloadSchema = z.strictObject({
  note: z.string().min(1).max(500),
});
export type SettleOrderOtherwisePayload = z.infer<typeof settleOrderOtherwisePayloadSchema>;

/** `POST …/batches` — l'entité est demandée, jamais devinée. */
export const constituteBatchesPayloadSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  /** ISO — la clôture que l'écran montre ; 409 si ce n'est pas la dernière. Absente : la dernière. */
  periodClosesAt: z.string().min(1).optional(),
});
export type ConstituteBatchesPayload = z.infer<typeof constituteBatchesPayloadSchema>;

/** `POST …/closures/send` — télécharger vaut envoi : tous les fichiers de la clôture, ou aucun. */
export const sendClosureBatchesPayloadSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  periodClosesAt: z.string().min(1),
});
export type SendClosureBatchesPayload = z.infer<typeof sendClosureBatchesPayloadSchema>;

/** `POST …/closures/redo` — annule les fichiers pas envoyés et les prépare de nouveau. */
export const redoClosureBatchesPayloadSchema = z.strictObject({
  legalEntityId: z.string().min(1),
  periodClosesAt: z.string().min(1),
  /** « J'ai vérifié sur CENET : aucune remise » — exigé si un fichier a été téléchargé. */
  notSentAttested: z.boolean(),
});
export type RedoClosureBatchesPayload = z.infer<typeof redoClosureBatchesPayloadSchema>;

/** `POST …/batches/:id/never-sent` — « J'ai vérifié sur CENET : aucune remise ». */
export const declareNeverSentPayloadSchema = z.strictObject({ attested: z.literal(true) });
export type DeclareNeverSentPayload = z.infer<typeof declareNeverSentPayloadSchema>;

/**
 * Une ligne de l'**aperçu du mois** : ce que la prochaine préparation du lot
 * débiterait à ce payeur, calculé comme le lot (plan
 * `documentation/comptabilite/prelevement/prelevement-automatique.md`, PA4) — la
 * facture de ses bons en une fois, pas leur somme.
 */
export interface CollectionPreviewLineView {
  readonly scheme: "CORE" | "B2B";
  readonly payerCompanyId: string;
  readonly debtorName: string;
  readonly orderCount: number;
  /** Le total de la facture de la ligne — ce qui serait prélevé. */
  readonly amountCents: number;
  /** Σ des totaux des bons. */
  readonly ordersTotalCents: number;
  /**
   * L'écart entre ce qui est prélevé et ses bons, factures libres mises à
   * part, signé, calculé par le serveur : l'écran ne refait pas
   * d'arithmétique sur l'argent (2026-10-24).
   */
  readonly gapCents: number;
  /** Ses factures libres. Absent d'une réponse d'avant ce champ. */
  readonly manualInvoicesCents?: number;
  readonly manualInvoiceCount?: number;
}

/** L'aperçu d'un mois prélevable : rien n'est écrit, rien n'est verrouillé. */
export interface CollectionPreviewOpenView {
  readonly state: "open";
  /** ISO — inclusif. */
  readonly cycleStartsAt: string;
  /** ISO — exclusif : la prochaine clôture. */
  readonly cycleClosesAt: string;
  /** ISO — la mise en service du prélèvement : aucune commande d'avant n'entre. */
  readonly floorAt: string;
  /** Dans l'ordre des rangs du lot (par schéma, puis par nom). */
  readonly lines: readonly CollectionPreviewLineView[];
  readonly totalCents: number;
  readonly ordersTotalCents: number;
  /**
   * L'écart `totalCents − ordersTotalCents`, signé, calculé par le serveur :
   * l'écran ne refait pas d'arithmétique sur l'argent (revue du 2026-10-24).
   */
  readonly gapCents: number;
  /** Les bons qui seraient écartés, et pourquoi. */
  readonly exclusions: readonly CollectionExclusionView[];
  /** Les factures libres qui seraient écartées. Absent d'une réponse d'avant ce champ. */
  readonly invoiceExclusions?: readonly CollectionInvoiceExclusionView[];
  /** Les payeurs sans mandat — ils rendraient le lot non déposable. */
  readonly unmandatedCompanies: readonly string[];
  /** Les modes des clients que ce lot prélèverait (même règle que `CollectionBatchView.payerModes`). */
  readonly payerModes: readonly BillingRhythmKind[];
}

/**
 * Le mois n'est pas encore prélevable : la mise en service tombe après sa
 * clôture. Les deux dates disent quand le premier le sera.
 */
export interface CollectionPreviewNotYetOpenView {
  readonly state: "not_yet_open";
  /** ISO — la mise en service du prélèvement. */
  readonly floorAt: string;
  /** ISO — la clôture du premier mois prélevable. */
  readonly firstClosureAt: string;
}

/** `GET admin/accounting/collection/preview?legalEntityId=` */
export type CollectionPreviewView = CollectionPreviewOpenView | CollectionPreviewNotYetOpenView;
