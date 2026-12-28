import type { OrderSaleUnit } from "@lfd/contracts";
import { z } from "zod";

/**
 * **Ce qu'un événement demande, et à qui** — le client sans compte, les
 * fournisseurs et les lignes d'une commande de l'événement
 * (`documentation/evenements/plan-bons-de-commande.md`, § 3).
 *
 * Le contrat ne tient que la FORME : un libellé vide, un produit confié à un
 * fournisseur extérieur ou un nom déjà pris sont refusés par le domaine.
 */

/** Des bornes de saisie, pas des règles. */
const NAME_MAX = 120;
const TEXT_MAX = 200;
const NOTE_MAX = 500;

/** Le nombre de lignes d'une commande de l'événement, retirées non comprises. */
export const EVENT_LINES_MAX = 200;

/** **Le client sans compte** : facturé hors de l'application. Remplace le client enregistré. */
export const setEventContactPayloadSchema = z.object({
  name: z.string().max(NAME_MAX),
  phone: z.string().max(NAME_MAX).nullable(),
  email: z.string().max(TEXT_MAX).nullable(),
});
export type SetEventContactPayload = z.infer<typeof setEventContactPayloadSchema>;

/** Le client sans compte, relu. */
export interface EventContactView {
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
}

/**
 * `workshop` : notre atelier, qui fabrique des produits du catalogue.
 * `external` : une autre entité, qui ne reçoit qu'un bon.
 */
export const eventSupplierKindSchema = z.enum(["workshop", "external"]);
export type EventSupplierKind = z.infer<typeof eventSupplierKindSchema>;

/**
 * **Le compte maison** au nom duquel l'atelier sera commandé. `null` tant qu'il
 * n'est pas choisi : les lignes se saisissent déjà, la commande l'exigera.
 */
export const eventSupplierAccountSchema = z.object({
  companyId: z.string().min(1),
  buyerUserId: z.string().min(1),
});

/** Créer un fournisseur ; sa nature ne change plus ensuite. */
export const createEventSupplierPayloadSchema = z.object({
  name: z.string().max(NAME_MAX),
  kind: eventSupplierKindSchema,
  account: eventSupplierAccountSchema.nullable(),
});
export type CreateEventSupplierPayload = z.infer<typeof createEventSupplierPayloadSchema>;

/** Modifier un fournisseur : l'ensemble remplace le précédent. */
export const reviseEventSupplierPayloadSchema = createEventSupplierPayloadSchema.omit({
  kind: true,
});
export type ReviseEventSupplierPayload = z.infer<typeof reviseEventSupplierPayloadSchema>;

/** Un fournisseur ; les noms du compte sont ceux du dernier enregistrement. */
export interface EventSupplierView {
  readonly id: string;
  readonly name: string;
  readonly kind: EventSupplierKind;
  readonly account: {
    readonly companyId: string;
    readonly companyName: string;
    readonly buyerUserId: string;
    readonly buyerName: string;
  } | null;
  /** ISO 8601, ou `null` tant qu'il se choisit. */
  readonly archivedAt: string | null;
}

export interface EventSupplierCreated {
  readonly id: string;
}

/** Un produit du catalogue qu'une ligne peut nommer. */
export interface EventArticleView {
  readonly sku: string;
  readonly name: string;
  readonly saleUnit: OrderSaleUnit;
}

/**
 * **Une ligne telle que l'écran l'envoie.** `id` est `null` pour une ligne
 * neuve. L'unité d'un produit du catalogue ne se reçoit pas : le serveur la lit.
 */
export const eventLinePayloadSchema = z.object({
  id: z.string().min(1).nullable(),
  /** « Pains », « Buffet dessert ». */
  section: z.string().max(NAME_MAX).nullable(),
  label: z.string().max(TEXT_MAX),
  sku: z.string().min(1).nullable(),
  /** En grammes pour un produit vendu au poids. */
  quantity: z.number().int(),
  /** Un texte court sans produit du catalogue (« pièce », « plat ») ; `null` avec. */
  unit: z.string().max(NAME_MAX).nullable(),
  /** « 14 de chaque ». */
  note: z.string().max(NOTE_MAX).nullable(),
  /** Il manque une information : la ligne ne pourra pas partir sur un bon. */
  incomplete: z.boolean(),
  /** `null` : personne ne la fournit (un service, un forfait). */
  supplierId: z.string().min(1).nullable(),
});
export type EventLinePayload = z.infer<typeof eventLinePayloadSchema>;

/**
 * **Les lignes d'une commande, d'un bloc et dans l'ordre.** Une ligne absente
 * est retirée. `expectedRevision` est celle qui a été lue : une autre personne a
 * enregistré entre-temps, et la demande est refusée plutôt que d'effacer la sienne.
 */
export const setEventOrderLinesPayloadSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  lines: z.array(eventLinePayloadSchema).max(EVENT_LINES_MAX),
});
export type SetEventOrderLinesPayload = z.infer<typeof setEventOrderLinesPayloadSchema>;

/** Une ligne en vigueur, relue. */
export interface EventLineView {
  readonly id: string;
  readonly section: string | null;
  readonly label: string;
  readonly sku: string | null;
  /** L'unité de vente du catalogue ; `null` sans produit. */
  readonly saleUnit: OrderSaleUnit | null;
  readonly quantity: number;
  readonly unit: string | null;
  readonly note: string | null;
  readonly incomplete: boolean;
  readonly supplierId: string | null;
  /** Son nom d'aujourd'hui, archivé compris. */
  readonly supplierName: string | null;
}
