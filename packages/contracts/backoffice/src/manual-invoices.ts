/**
 * **La facture libre** (`documentation/comptabilite/facturation/plan-facture-libre.md`,
 * § 2.7) : la saisie — émettre, avoir, aperçu — et ce que l'écran lit des
 * factures libres et de leurs acheteurs ponctuels. Les règles — montants,
 * remises, acheteur, moyen — sont jugées par l'API, qui nomme chaque refus ;
 * ces schémas ne tiennent que la forme. Le référentiel (activités, articles,
 * réglages) est dans `manual-invoicing-references.ts`.
 */

import { z } from "zod";

const isoDay = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ");

/** Ce qu'une saisie accepte d'un coup : des lignes en nombre, avec de la marge. */
export const MANUAL_INVOICE_LINES_MAX = 200;
export const MANUAL_INVOICE_FEES_MAX = 20;
const TEXT_MAX = 300;
const ADDRESS_LINES_MAX = 6;
const REASON_MAX = 300;

/** Une remise : un pourcentage en points de base (500 = 5 %), ou un montant entier. */
export const manualAmountPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), basisPoints: z.number().int() }),
  z.object({ kind: z.literal("amount"), value: z.number().int() }),
]);
export type ManualAmountPayload = z.infer<typeof manualAmountPayloadSchema>;

/** Les catalogues où une ligne se prend. */
export const BILLABLE_ARTICLE_SOURCES = ["folie_coffee"] as const;
export type BillableArticleSource = (typeof BILLABLE_ARTICLE_SOURCES)[number];

/**
 * L'article de catalogue d'une ligne. `priceOrigin` : `buyer`, le prix est
 * celui proposé pour l'acheteur ; `manual`, l'équipe l'a tapé, et rien ne le
 * recalcule.
 */
export const manualLineCatalogueSchema = z.object({
  source: z.enum(BILLABLE_ARTICLE_SOURCES),
  /** Le SKU, imprimé comme référence de la ligne (BT-155). */
  reference: z.string().min(1).max(TEXT_MAX),
  priceOrigin: z.enum(["buyer", "manual"]),
});
export type ManualLineCatalogue = z.infer<typeof manualLineCatalogueSchema>;

/**
 * Une ligne : un article choisi (facultatif) la pré-remplit, la ligne fait
 * foi. Un article de la comptabilité (`articleId`) ou d'un catalogue
 * (`catalogue`) ; les deux ensemble, le catalogue donne la référence.
 */
export const manualLinePayloadSchema = z.object({
  articleId: z.string().min(1).optional(),
  catalogue: manualLineCatalogueSchema.optional(),
  label: z.string().max(TEXT_MAX),
  unitCode: z.enum(["H87", "KGM"]).optional(),
  quantityThousandths: z.number().int(),
  unitPriceMillicents: z.number().int(),
  vatRate: z.number(),
  discount: manualAmountPayloadSchema.optional(),
});
export type ManualLinePayload = z.infer<typeof manualLinePayloadSchema>;

export const manualEntryPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("line"), line: manualLinePayloadSchema }),
  z.object({
    kind: z.literal("group"),
    heading: z.string().max(TEXT_MAX),
    lines: z.array(manualLinePayloadSchema).max(MANUAL_INVOICE_LINES_MAX),
    discount: manualAmountPayloadSchema.optional(),
  }),
]);
export type ManualEntryPayload = z.infer<typeof manualEntryPayloadSchema>;

/** Un acheteur saisi sur place : un pro hors annuaire, ou un particulier. */
export const oneOffBuyerPayloadSchema = z.object({
  kind: z.enum(["business", "person"]),
  name: z.string().max(TEXT_MAX),
  legalForm: z.string().max(TEXT_MAX).optional(),
  siren: z.string().max(TEXT_MAX).optional(),
  vatNumber: z.string().max(TEXT_MAX).optional(),
  addressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX),
  /** ISO 3166-1 alpha-2. */
  countryCode: z.string().max(2),
  /** Facultative : l'adresse où part sa facture. Absente, le PDF se télécharge. */
  email: z.string().max(TEXT_MAX).optional(),
  /** `common` : « clients divers » ; `own` : un code à lui, proposé depuis son nom. */
  ledgerChoice: z.enum(["common", "own"]),
});
export type OneOffBuyerPayload = z.infer<typeof oneOffBuyerPayloadSchema>;

export const manualInvoiceBuyerPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("company"), companyId: z.string().min(1) }),
  z.object({ kind: z.literal("one_off"), buyer: oneOffBuyerPayloadSchema }),
  /** Un acheteur ponctuel déjà saisi : le même payeur, son choix comptable et son code. */
  z.object({ kind: z.literal("one_off_existing"), oneOffBuyerId: z.string().min(1) }),
]);
export type ManualInvoiceBuyerPayload = z.infer<typeof manualInvoiceBuyerPayloadSchema>;

/**
 * Le moyen : virement (échéance saisie, sinon le délai de l'entité), au
 * compte (au virement seulement), ou offerte. Le lien viendra à part.
 */
export const manualPaymentPayloadSchema = z.discriminatedUnion("choice", [
  z.object({ choice: z.literal("transfer"), dueOn: isoDay().optional() }),
  z.object({ choice: z.literal("on_account") }),
  z.object({ choice: z.literal("offered") }),
]);
export type ManualPaymentPayload = z.infer<typeof manualPaymentPayloadSchema>;

/** Un frais libre : à un taux choisi, ou au prorata des bases sans `vatRate`. */
export const manualFeePayloadSchema = z.object({
  label: z.string().max(TEXT_MAX),
  amountCents: z.number().int(),
  vatRate: z.number().optional(),
});

/**
 * Ce que le calcul lit : l'activité, les lignes, les remises et les frais.
 * Partagé par la facture libre et son devis (`manual-quotes.ts`).
 */
export const manualCalculationShape = {
  /** Absente : la pièce est « À ranger », et l'export comptable la retient. */
  activityId: z.string().min(1).optional(),
  entries: z.array(manualEntryPayloadSchema).min(1).max(MANUAL_INVOICE_LINES_MAX),
  documentDiscount: manualAmountPayloadSchema.optional(),
  deliveryCents: z.number().int().optional(),
  fees: z.array(manualFeePayloadSchema).max(MANUAL_INVOICE_FEES_MAX).optional(),
};

/** `POST admin/accounting/manual-invoices` — émettre une facture libre. */
export const issueManualInvoicePayloadSchema = z.object({
  legalEntityId: z.string().min(1),
  buyer: manualInvoiceBuyerPayloadSchema,
  /** La date de livraison (biens), obligatoire ; le premier jour d'une période. */
  deliveredOn: isoDay(),
  /** Le dernier jour d'une livraison sur plusieurs jours ; absent, un seul jour. */
  deliveredUntil: isoDay().optional(),
  /** L'adresse de livraison, si elle diffère de celle de facturation. */
  deliveryAddressLines: z.array(z.string().max(TEXT_MAX)).max(ADDRESS_LINES_MAX).optional(),
  payment: manualPaymentPayloadSchema,
  ...manualCalculationShape,
});
export type IssueManualInvoicePayload = z.infer<typeof issueManualInvoicePayloadSchema>;

/**
 * `POST admin/accounting/manual-invoices/preview` — le calcul de la saisie,
 * sans rien écrire : l'arithmétique qui facturera. `offered` : la facture
 * offerte (lignes à leur prix, remise de 100 %).
 */
export const previewManualInvoicePayloadSchema = z.object({
  ...manualCalculationShape,
  offered: z.boolean().optional(),
});
export type PreviewManualInvoicePayload = z.infer<typeof previewManualInvoicePayloadSchema>;

/**
 * `POST admin/accounting/manual-invoices/:invoiceId/credit-notes` — un
 * montant TTC en centimes, ou l'avoir total, et le motif imprimé.
 */
export const creditManualInvoicePayloadSchema = z.union([
  z.object({ amountCents: z.number().int(), reason: z.string().max(REASON_MAX) }).strict(),
  z.object({ total: z.literal(true), reason: z.string().max(REASON_MAX) }).strict(),
]);
export type CreditManualInvoicePayload = z.infer<typeof creditManualInvoicePayloadSchema>;

/** Une pièce libre sans activité choisie : l'export la retient, elle seule. */
export const UNCLASSIFIED_ACTIVITY_ID = "unclassified";
/** Une pièce tenue, par choix, hors de l'export et des circuits de prélèvement. */
export const OUTSIDE_LEDGER_ACTIVITY_ID = "outside-ledger";

/**
 * `POST admin/accounting/manual-invoices/:invoiceId/activity` — ranger la
 * facture et ses avoirs, ou les tenir hors circuits.
 */
export const classifyManualInvoicePayloadSchema = z.object({
  activityId: z.string().min(1),
});
export type ClassifyManualInvoicePayload = z.infer<typeof classifyManualInvoicePayloadSchema>;

/** `GET admin/accounting/manual-invoices` — les filtres, tous facultatifs ; bornes incluses. */
export const manualInvoicesQuerySchema = z.object({
  legalEntityId: z.string().min(1).optional(),
  from: isoDay().optional(),
  to: isoDay().optional(),
  /** L'acheteur : l'id d'un client, ou celui d'un acheteur ponctuel. */
  buyerId: z.string().min(1).optional(),
  activityId: z.string().min(1).optional(),
});
export type ManualInvoicesQuery = z.infer<typeof manualInvoicesQuerySchema>;

/** `GET admin/accounting/one-off-buyers` — par nom, dans une entité si elle est donnée. */
export const oneOffBuyersQuerySchema = z.object({
  q: z.string().trim().min(1).max(TEXT_MAX),
  legalEntityId: z.string().min(1).optional(),
});
export type OneOffBuyersQuery = z.infer<typeof oneOffBuyersQuerySchema>;

/** Une ligne calculée, telle que la facture l'imprimera. */
export interface ManualInvoiceLineView {
  readonly label: string;
  /** Le code article (BT-155) ; `null` sans article. */
  readonly itemReference: string | null;
  /** L'intitulé du groupe de la ligne ; `null` hors groupe. */
  readonly heading: string | null;
  readonly unitCode: string;
  readonly quantityThousandths: number;
  /** Le prix unitaire HT net (BT-146). */
  readonly unitPriceMillicents: number;
  /** Le prix brut d'un rabais unitaire (BT-148) ; `null` sans rabais. */
  readonly grossUnitPriceMillicents: number | null;
  readonly vatRate: number;
  /** Le HT de la ligne (BT-131), net de toutes ses remises. */
  readonly amountCents: number;
  /** La part d'une remise de groupe (BT-136) ; `null` sans. */
  readonly lineAllowanceCents: number | null;
  /** Les motifs imprimés : rabais unitaire, puis part de groupe. */
  readonly allowanceReasons: readonly string[];
}

/** Une remise ou un frais de document, tous taux confondus. */
export interface ManualInvoiceAdjustmentView {
  readonly isCharge: boolean;
  readonly key: string;
  readonly reason: string;
  readonly amountCents: number;
}

/** Un taux de la ventilation. */
export interface ManualInvoiceVatCategoryView {
  readonly rate: number;
  readonly goodsHtCents: number;
  readonly taxableBaseCents: number;
  readonly vatCents: number;
}

/** Le calcul entier : lignes, remises et frais de document, ventilation, totaux. */
export interface ManualInvoiceCalculationView {
  readonly lines: readonly ManualInvoiceLineView[];
  readonly adjustments: readonly ManualInvoiceAdjustmentView[];
  readonly categories: readonly ManualInvoiceVatCategoryView[];
  readonly goodsHtCents: number;
  readonly allowancesCents: number;
  readonly chargesCents: number;
  /** Le total HT. */
  readonly taxableBaseCents: number;
  readonly vatCents: number;
  /** Le TTC. */
  readonly totalCents: number;
}

/** Un avoir émis sur une facture libre. */
export interface ManualCreditNoteView {
  readonly id: string;
  readonly number: string;
  readonly issuedOn: string;
  readonly totalTtcCents: number;
}

/** Une facture libre dans la liste. */
export interface ManualInvoiceSummaryView {
  readonly id: string;
  readonly number: string;
  readonly legalEntity: { readonly id: string; readonly name: string | null };
  readonly issuedOn: string;
  /** `null` : rien à payer (offerte). */
  readonly dueOn: string | null;
  /** L'id d'un client, ou celui d'un acheteur ponctuel. */
  readonly buyerId: string;
  readonly buyerName: string;
  readonly buyerKind: "company" | "one_off_business" | "one_off_person";
  readonly activity: { readonly id: string; readonly name: string | null };
  readonly totalHtCents: number;
  readonly totalTtcCents: number;
  readonly nothingDue: boolean;
  readonly creditNotes: readonly ManualCreditNoteView[];
  /** Le TTC qu'un avoir peut encore reprendre ; 0 pour une offerte. */
  readonly remainingCreditableCents: number;
}

export interface ManualInvoicesView {
  readonly invoices: readonly ManualInvoiceSummaryView[];
}

/**
 * L'état de l'e-mail « Votre facture » d'une facture libre (ou « Votre avoir »
 * d'un de ses avoirs) :
 *
 * - `sent` : demandé au service d'e-mails (`sentAt`, la première demande) ;
 * - `held` : retenu (envoi manuel), « Envoyer la facture » le fait partir ;
 * - `no_recipient` : personne à qui l'envoyer — un ponctuel sans adresse, ou
 *   un client sans contact de facturation ; le PDF se remet à la main ;
 * - `pending` : envoi automatique en cours, pas encore demandé.
 */
export const MANUAL_INVOICE_NOTICE_STATES = ["sent", "held", "no_recipient", "pending"] as const;
export type ManualInvoiceNoticeState = (typeof MANUAL_INVOICE_NOTICE_STATES)[number];

export interface ManualInvoiceNoticeView {
  readonly state: ManualInvoiceNoticeState;
  /** ISO 8601 ; `null` hors `sent`. */
  readonly sentAt: string | null;
  /** Les adresses que l'e-mail vise aujourd'hui (vide : personne). */
  readonly recipients: readonly string[];
}

/** Un avoir au détail de sa facture : l'état de son e-mail « Votre avoir ». */
export interface ManualCreditNoteDetailView extends ManualCreditNoteView {
  readonly notice: ManualInvoiceNoticeView;
}

/** Une facture libre, et ce qu'elle a figé. */
export interface ManualInvoiceDetailView extends ManualInvoiceSummaryView {
  readonly deliveryPeriod: { readonly start: string; readonly end: string } | null;
  readonly calculation: ManualInvoiceCalculationView;
  readonly notice: ManualInvoiceNoticeView;
  readonly creditNotes: readonly ManualCreditNoteDetailView[];
  /** Son prélèvement ; `null` : elle n'y est pas. Absent d'une réponse d'avant ce champ. */
  readonly collection?: ManualInvoiceCollectionView | null;
}

/** Où en est le prélèvement d'une facture libre émise « au compte ». */
export interface ManualInvoiceCollectionView {
  readonly state:
    | "due"
    | "batched"
    | "excluded"
    | "collected"
    | "returned"
    | "settled_otherwise"
    | "settled_by_transfer"
    | "written_off"
    | "nothing_due";
  /** `AAAA-MM-JJ` : le jour prévu, ou celui de son lot ; `null` : pas encore connu. */
  readonly day: string | null;
  /** Débitée, et pas renvoyée : un avoir total laisse alors une somme à rembourser. */
  readonly debited: boolean;
}

/** `GET …/manual-invoices/on-account-terms` : ce que « Au compte » fera pour ce client. */
export const manualOnAccountTermsQuerySchema = z.strictObject({
  legalEntityId: z.string().min(1),
  companyId: z.string().min(1),
});
export type ManualOnAccountTermsQuery = z.infer<typeof manualOnAccountTermsQuerySchema>;

export interface ManualOnAccountTermsView {
  readonly means: "sepa_debit" | "bank_transfer" | "card_link";
  /** `AAAA-MM-JJ` du prochain prélèvement du client ; `null` hors prélèvement, ou refusé. */
  readonly collectionDay: string | null;
  /** Pourquoi « Au compte » est refusé, et quoi faire ; `null` : il est possible. */
  readonly refusal: string | null;
}

/** Un acheteur ponctuel déjà saisi, pour pré-remplir une saisie. */
export interface OneOffBuyerView {
  readonly id: string;
  readonly kind: "business" | "person";
  readonly name: string;
  readonly legalForm: string | null;
  readonly siren: string | null;
  readonly vatNumber: string | null;
  readonly addressLines: readonly string[];
  readonly countryCode: string;
  /** `null` : sans adresse, sa facture ne part pas par e-mail. */
  readonly email: string | null;
  readonly legalEntityId: string;
  readonly ledgerChoice: "common" | "own";
  readonly createdAt: string;
}

export interface OneOffBuyersView {
  readonly buyers: readonly OneOffBuyerView[];
}

/** Ce que rend une création de la facture libre (facture, avoir, activité, article) : l'identifiant créé. */
export interface ManualInvoicingCreatedView {
  readonly id: string;
}
