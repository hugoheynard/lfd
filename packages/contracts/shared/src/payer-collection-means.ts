import { z } from "zod";

/**
 * **Comment un payeur au compte règle** (plan
 * `documentation/comptabilite/le-paiement-par-virement.md`, V1) :
 * par prélèvement SEPA, par virement à réception de facture, ou par carte sur
 * le lien de paiement de chaque facture (`card_link`,
 * `plan-facture-payee-par-lien.md`, I2 — au compte seulement, jamais pour un
 * organisme public). Des VALEURS : elles vivent en base, elles ne se
 * renomment que par migration.
 */
export const COLLECTION_MEANS = ["sepa_debit", "bank_transfer", "card_link"] as const;

export const collectionMeansSchema = z.enum(COLLECTION_MEANS);
export type CollectionMeansName = z.infer<typeof collectionMeansSchema>;

/** La longueur d'un motif de changement : une phrase, pas une note. */
export const COLLECTION_MEANS_REASON_MAX = 500;

/**
 * Changer le moyen d'un payeur (`PUT …/payers/:companyId/collection-means`).
 * Le motif est une FORME ici (texte) ; le domaine refuse un motif vide.
 */
export const setPayerCollectionMeansPayloadSchema = z.strictObject({
  means: collectionMeansSchema,
  reason: z.string().max(COLLECTION_MEANS_REASON_MAX),
});
export type SetPayerCollectionMeansPayload = z.infer<typeof setPayerCollectionMeansPayloadSchema>;

/**
 * Le moyen d'encaissement d'un compte chez une entité. Un site qui suit la
 * facturation de son principal lit celui du principal (`payerCompanyId` est
 * alors le principal, `followsPayer` le nomme).
 */
export interface PayerCollectionMeansView {
  readonly legalEntityId: string;
  /** Le compte demandé. */
  readonly companyId: string;
  /** Le payeur dont le moyen fait foi : le compte, ou son principal. */
  readonly payerCompanyId: string;
  /** Le principal que ce site suit en facturation ; `null` : le compte règle seul. */
  readonly followsPayer: { readonly id: string; readonly name: string } | null;
  readonly means: CollectionMeansName;
  /**
   * Le payeur commande au compte (un crédit lui est accordé). La carte par
   * lien ne se choisit qu'alors : l'écran guide l'ordre — accorder le compte,
   * puis choisir la carte.
   */
  readonly onAccount: boolean;
  /**
   * Les moyens que le serveur accepterait aujourd'hui pour ce payeur, dans
   * l'ordre du catalogue — les autres sont refusés avec le geste à faire
   * d'abord. Vide pour un site qui suit son principal : son moyen se règle
   * sur le principal.
   */
  readonly allowedMeans: readonly CollectionMeansName[];
  /** ISO — depuis quand ; `null` = prélèvement par défaut, jamais changé. */
  readonly since: string | null;
  readonly scheduled: {
    readonly means: CollectionMeansName;
    /** ISO — la clôture du payeur où il prend effet. */
    readonly effectiveAt: string;
    readonly reason: string;
  } | null;
}

/**
 * `GET companies/:companyId/collection-means` — comment le compte règle au
 * compte, pour l'espace client : la boutique dit « par virement à réception
 * de facture » et retire l'espace mandat au virement. Un site qui suit la
 * facturation de son principal lit celui du principal. Jamais d'IBAN : les
 * coordonnées ne sont que sur la facture.
 */
export interface MyCollectionMeansView {
  readonly means: CollectionMeansName;
}
