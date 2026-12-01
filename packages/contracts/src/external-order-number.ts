import { z } from "zod";

import type { StaffActorView } from "./admin-company.js";

/**
 * **La référence de commande donnée par le client** — le numéro du bon de
 * commande que son logiciel d'achats émet (« PO-2026-0778 »), recopié sur nos
 * papiers pour qu'il rapproche nos livraisons et nos factures de ses bons.
 * Notre numéro (`ORD-…`) reste la référence chez nous ; celle-ci est la
 * sienne. Elle ne partage rien avec l'engagement budgétaire d'un organisme
 * public, et n'entre dans aucune clé de facture.
 *
 * Doc : `documentation/commandes/passation/reference-de-commande-du-client.md`.
 */

/** La longueur la plus grande qu'une référence peut avoir, une fois rognée. */
export const EXTERNAL_ORDER_NUMBER_MAX_LENGTH = 50;

/**
 * **Les deux noms de la référence sur nos papiers** (décidés par Hugo le
 * 2026-12-01, Q4). Nos documents disent déjà « Commande n° ORD-… », « BL-… »
 * et « bon de commande » : « votre n° de commande » se confondrait avec eux,
 * et « référence client » désigne déjà l'encart en tête du dossier société.
 *
 * - `customer` : ce que lit le client — courriel, bon de commande, bon de
 *   livraison, « Mes commandes » ;
 * - `team` : ce que lit l'équipe — fiche commande, feuille et dossier du
 *   fournil.
 */
export const EXTERNAL_ORDER_NUMBER_LABELS = {
  customer: "Votre référence de commande",
  team: "Réf. de commande donnée par le client",
} as const;

/**
 * Le réglage « Ce client donne une référence de commande », posé par
 * l'équipe sur la fiche d'une société
 * (`PUT /admin/companies/:companyId/external-order-number`).
 *
 * - `own` : la valeur propre de la société. `null` : pas de valeur propre —
 *   sur un site seulement, qui revient alors à l'héritage de son principal
 *   par sa propre fiche ; refusé sur un principal ou une société seule, qui
 *   n'ont personne dont hériter ;
 * - `sitesInherit` : « concerne aussi ses sites » — sur un principal
 *   seulement. Ses sites suivent alors sa case, sites créés plus tard compris ;
 * - `siteOverrides` : les dérogations de ceux de ses sites que l'écran cite.
 *   `true` ou `false` l'emporte sur l'héritage ; `null` retire la dérogation,
 *   et le site suit de nouveau son principal. Un site absent de la liste
 *   n'est pas touché.
 *
 * Sur un site ou une société seule, `sitesInherit` est `false` et
 * `siteOverrides` vide. Le schéma ne tient que la FORME : qu'un site soit bien
 * un site de ce principal, qu'il ne soit cité qu'une fois, qu'un site ne
 * fasse pas hériter, et que `own: null` vise un site, se juge au serveur.
 */
export const externalOrderNumberScopePayloadSchema = z.object({
  own: z.boolean("la case de la société : oui, non, ou comme le principal").nullable(),
  sitesInherit: z.boolean("« concerne aussi ses sites » : oui ou non"),
  siteOverrides: z.array(
    z.object({
      siteId: z.string().trim().min(1, "site requis"),
      enabled: z.boolean("la case du site : oui, non, ou comme le principal").nullable(),
    }),
  ),
});
export type ExternalOrderNumberScopePayload = z.infer<typeof externalOrderNumberScopePayloadSchema>;

/** Un site d'un principal, son réglage et d'où il vient. */
export interface ExternalOrderNumberSiteView {
  readonly siteId: string;
  /** Le nom sous lequel le site se reconnaît (l'enseigne, à défaut la raison sociale). */
  readonly name: string;
  /** Sans dérogation : le site suit la case « concerne aussi ses sites » de son principal. */
  readonly inherits: boolean;
  /** Sa dérogation, `null` sans dérogation. */
  readonly override: boolean | null;
  /** Ce que la passation appliquera aujourd'hui. */
  readonly effective: boolean;
}

/**
 * **Le réglage d'une société et de ses sites**, pour la carte de la fiche
 * client (`GET /admin/companies/:companyId/external-order-number`). La
 * valeur effective se lit dans cet ordre : la valeur propre, sinon « concerne
 * aussi ses sites » du principal, sinon non — la règle même de la passation.
 */
export interface ExternalOrderNumberScopeView {
  readonly companyId: string;
  /** Sa valeur propre, `null` sans valeur propre (jamais réglée, ou un site qui suit son principal). */
  readonly own: boolean | null;
  /** Ce que la passation appliquera aujourd'hui à une commande de cette société. */
  readonly effective: boolean;
  /** « Concerne aussi ses sites » ; toujours `false` sur un site. */
  readonly sitesInherit: boolean;
  /** Son principal, `null` quand elle n'est le site de personne. */
  readonly parentCompanyId: string | null;
  /** L'agent du dernier réglage de cette société, tel que figé ce jour-là ; `null` jamais réglée. */
  readonly recordedBy: StaffActorView | null;
  /** Instant ISO du dernier réglage de cette société ; `null` jamais réglée. */
  readonly recordedAt: string | null;
  /** Ses sites, dans l'ordre de leur ouverture ; vide pour un site ou une société seule. */
  readonly sites: readonly ExternalOrderNumberSiteView[];
}

/**
 * **Le champ de la boutique** — `GET /me/external-order-number` : la société
 * active accepte-t-elle une référence de commande donnée par le client ? Lue
 * sur la société du contexte de la requête, jamais de l'URL, avec la règle
 * de la passation (valeur propre, sinon l'héritage du principal). Une
 * personne sans société active lit `false`.
 */
export interface MyExternalOrderNumberView {
  readonly accepted: boolean;
}

/**
 * La correction de la référence d'une commande, par l'équipe
 * (`PUT /admin/orders/:orderId/external-order-number`) ou par le client
 * (`PUT /orders/:id/external-order-number`), tant que la comptabilité ne l'a
 * pas prise. `null` ou vide l'efface — toujours permis ; en poser une demande
 * le réglage coché pour la société de la commande.
 */
export const correctExternalOrderNumberPayloadSchema = z.object({
  externalOrderNumber: z.string("référence de commande : un texte").nullable(),
});
export type CorrectExternalOrderNumberPayload = z.infer<
  typeof correctExternalOrderNumberPayloadSchema
>;

/**
 * Les codes des refus de la référence (`AppError.code`), pour que l'écran
 * place le message sous le bon champ.
 */
export const EXTERNAL_ORDER_NUMBER_ERRORS = {
  /** 400 — plus de 50 caractères, ou un caractère non imprimable (retour à la ligne compris). */
  invalid: "external_order_number.invalid",
  /** 409 — une référence envoyée pour une société dont le réglage n'est pas coché. */
  notAccepted: "external_order_number.not_accepted",
  /** 409 — la commande est déjà facturée (ou engagée en comptabilité) : la référence est figée. */
  alreadyInvoiced: "external_order_number.already_invoiced",
  /** 409 — la commande attend son numéro d'engagement sur un devis de période. */
  inPeriodQuote: "external_order_number.in_period_quote",
  /** 409 — un site qui n'est pas un site de la société réglée. */
  foreignSite: "external_order_number.foreign_site",
  /** 400 — le même site cité deux fois dans un réglage. */
  repeatedSite: "external_order_number.repeated_site",
  /** 409 — « concerne aussi ses sites » sur une société qui est elle-même un site. */
  sitesInheritOnSite: "external_order_number.sites_inherit_on_site",
  /** 400 — « comme le principal » (`own: null`) sur une société qui n'est le site de personne. */
  ownRequired: "external_order_number.own_required",
} as const;
