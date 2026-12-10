import { z } from "zod";

import type { CompanyStatus } from "./customer-sheet.js";
import { deliveryAddressPayloadSchema } from "./address.js";
import type { SiteMenuStanding, SubAccountMenuSummary } from "./sub-account-menu.js";

/**
 * **Les sous-comptes d'un compte pro** — plan
 * `documentation/comptes-client/sous-comptes.md` (lot S1).
 *
 * Un sous-compte EST une société (§1) : il commande, il est livré, il a ses
 * adresses. Ce qui est neuf se limite au LIEN vers son principal et aux
 * ASPECTS qu'il en suit, chacun par période datée (§2.1).
 */

/**
 * Ce qu'un sous-compte peut suivre de son principal (§2.1) :
 *
 * - `billing` — facturé ET prélevé au nom du principal (identité et RIB vont
 *   ensemble, Q3) ;
 * - `pricing` — la mercuriale et les engagements du principal. Décidé par le
 *   commercial, derrière le droit de tarification (Q9) ;
 * - `contacts` — un contact du principal partagé avec le sous-compte.
 */
export const COMPANY_FOLLOW_ASPECTS = ["billing", "pricing", "contacts"] as const;
export type CompanyFollowAspect = (typeof COMPANY_FOLLOW_ASPECTS)[number];
export const companyFollowAspectSchema = z.enum(COMPANY_FOLLOW_ASPECTS);

/**
 * Les aspects qu'on suit depuis la fiche client (`b2b_companies`). `pricing`
 * n'y est PAS : il a sa route, derrière `b2b_pricing` (Q9).
 */
export const companyFicheFollowAspectSchema = z.enum(["billing", "contacts"]);

/** Une société citée : de quoi faire un lien et l'afficher. */
export interface CompanyRefView {
  readonly id: string;
  readonly enseigne: string;
}

/** Le principal d'un sous-compte, avec son statut : le suivi `billing` en dépend. */
export interface ParentCompanyView extends CompanyRefView {
  readonly status: CompanyStatus;
}

/**
 * Ce qu'est un sous-compte pour son principal, déduit du suivi `billing` en
 * cours (T29) : un **site** de la société (facturé à son nom, le chalet) ou
 * une **entité** distincte qui règle seule (l'établissement Club Med).
 */
export type SubAccountKind = "site" | "entity";

/**
 * Le principal d'un sous-compte tel que l'en-tête de la fiche client le
 * montre (badge « Site de / Entité rattachée à », T28).
 */
export interface SubAccountParentView extends CompanyRefView {
  readonly kind: SubAccountKind;
}

/** Un aspect suivi EN COURS, et depuis quand (ISO). */
export interface FollowedAspectView {
  readonly aspect: CompanyFollowAspect;
  readonly since: string;
}

/** Un sous-compte, tel que la fiche de son principal le liste (§4). */
export interface SubAccountView {
  readonly id: string;
  readonly enseigne: string;
  /** La ville de l'adresse de livraison par défaut, ou `null` s'il n'en a pas. */
  readonly city: string | null;
  readonly status: CompanyStatus;
  readonly followedAspects: readonly CompanyFollowAspect[];
  /**
   * Les mêmes suivis, avec la date de leur période en cours : la grille de
   * la page Sous-comptes du principal les règle et les date (2026-10-20).
   */
  readonly follows: readonly FollowedAspectView[];
  /** Quelle carte compte pour ce site : la sienne, la commune, ou aucune (§ 6.1). */
  readonly menuState: SiteMenuStanding;
  /**
   * La carte qui compte pour ce site (`menuState`), résumée — sa carte propre
   * ou la carte commune du principal ; `null` quand `menuState` vaut `none`.
   */
  readonly menu: SubAccountMenuSummary | null;
}

/** La place d'une société dans la hiérarchie des comptes, telle que la fiche la montre. */
export interface CompanyHierarchyView {
  /** Le principal, ou `null` : ce compte n'est le sous-compte de personne. */
  readonly parent: ParentCompanyView | null;
  /** Ses sous-comptes — vide pour un sous-compte (profondeur 1). */
  readonly subAccounts: readonly SubAccountView[];
  /** Les aspects qu'il suit en ce moment. Vide sans principal. */
  readonly follows: readonly FollowedAspectView[];
  /** « Compte de groupe, sans livraison » (§4). */
  readonly groupWithoutDelivery: boolean;
  /**
   * La forme de prélèvement EN VIGUEUR d'un sous-compte (§2.1 ter), depuis
   * `since`. `null` hors sous-compte, ou tant qu'aucune forme n'a été posée :
   * l'assemblage du lot applique alors `principal_mandate` (le mandat du
   * principal, facturation groupée).
   */
  readonly collectionForm: { readonly form: CollectionForm; readonly since: string } | null;
}

/**
 * `POST /admin/companies/:companyId/sub-accounts` — créer un sous-compte de
 * `:companyId`. Identité, première adresse de livraison, aspects à suivre.
 * Les règles (SIRET, longueurs, profondeur) sont celles du domaine : ce
 * schéma ne tient que la forme.
 */
export const createSubAccountPayloadSchema = z.strictObject({
  raisonSociale: z.string().default(""),
  enseigne: z.string(),
  formeJuridique: z.string().default(""),
  siret: z.string().default(""),
  siren: z.string().default(""),
  vatNumber: z.string().default(""),
  /**
   * Facultative depuis le 2026-10-05 (Hugo) : le panneau ne demande plus que
   * la sorte et le nom ; l'adresse se complète sur la fiche, et l'activation
   * garde ses exigences.
   */
  deliveryAddress: deliveryAddressPayloadSchema.optional(),
  follows: z.array(companyFollowAspectSchema).default([]),
  /**
   * Le contact du site, facultatif (décidé par Hugo le 2026-12-10). Rempli,
   * il devient le contact principal : un site qui suit `billing` d'un
   * principal actif est alors joignable et s'active à sa création. Les règles
   * (e-mail valide, téléphone) restent au domaine.
   */
  contact: z
    .strictObject({
      email: z.string().min(1),
      phone: z.string().min(1),
      firstName: z.string().default(""),
      lastName: z.string().default(""),
    })
    .optional(),
});
export type CreateSubAccountPayload = z.infer<typeof createSubAccountPayloadSchema>;

/** `POST /admin/companies/:companyId/parent` — rattacher à un principal. */
export const attachToParentPayloadSchema = z.strictObject({ parentId: z.string().min(1) });
export type AttachToParentPayload = z.infer<typeof attachToParentPayloadSchema>;

/** `POST /admin/companies/:companyId/follows` (et `/follows/stop`) — hors `pricing`. */
export const followAspectPayloadSchema = z.strictObject({ aspect: companyFicheFollowAspectSchema });
export type FollowAspectPayload = z.infer<typeof followAspectPayloadSchema>;

/** `POST /admin/companies/:companyId/group-without-delivery`. */
export const groupWithoutDeliveryPayloadSchema = z.strictObject({ enabled: z.boolean() });
export type GroupWithoutDeliveryPayload = z.infer<typeof groupWithoutDeliveryPayloadSchema>;

/**
 * Comment un site qui suit `billing` est prélevé (`sous-comptes.md`
 * §2.1 ter). Le débiteur nommé est toujours la société du principal :
 * - `principal_mandate` : le mandat du principal — une ligne pour la société ;
 * - `own_mandate_principal_iban` : un mandat du site, sur le RIB du principal ;
 * - `own_iban` : un mandat du site, sur le RIB du site.
 *
 * Les deux dernières donnent une ligne par site au prélèvement, et c'est la
 * « facturation séparée » du §2.1 côté prélèvement.
 */
export const COLLECTION_FORMS = [
  "principal_mandate",
  "own_mandate_principal_iban",
  "own_iban",
] as const;
export type CollectionForm = (typeof COLLECTION_FORMS)[number];

/** `PUT /admin/companies/:companyId/collection-form` — décision datée, à l'instant du geste. */
export const collectionFormPayloadSchema = z.strictObject({ form: z.enum(COLLECTION_FORMS) });
export type CollectionFormPayload = z.infer<typeof collectionFormPayloadSchema>;

/**
 * Une commande d'un site **détaché** qui reste à régler à la main
 * (`sous-comptes.md` §2.1 quater) : passée au compte de son principal,
 * écartée du prélèvement parce que le site ne le suit plus. Le principal n'est
 * jamais débité d'office ; la liste sert à la régler autrement.
 */
export interface DetachedUnpaidOrderView {
  readonly orderId: string;
  readonly orderNumber: string;
  /** ISO 8601 — la passation. */
  readonly placedAt: string;
  readonly totalCents: number;
  /** Le site qui a commandé. */
  readonly site: CompanyRefView;
  /** Le principal qui le réglait à la commande — le payeur copié. */
  readonly payer: CompanyRefView;
  /** ISO 8601 — quand le lot l'a écartée. */
  readonly excludedAt: string;
}

/** `GET …/detached-unpaid-orders` — de la plus ancienne à la plus récente. */
export interface DetachedUnpaidOrdersView {
  readonly orders: readonly DetachedUnpaidOrderView[];
}
