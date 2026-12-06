import { z } from "zod";

import { assignableRoleSchema } from "./company-member.js";
import { societyConsentAnswerSchema } from "./marketing-consent.js";

/**
 * Les corps des gestes de compte — profil, préférences, sociétés, contacts —
 * que la boutique et le back-office envoient, et que l'API valide.
 *
 * Schémas de **forme** : ils n'expriment aucune règle métier. La validité d'un
 * e-mail, d'un téléphone ou d'un SIRET appartient aux value objects, qui la
 * tiennent quel que soit le chemin d'entrée ; ici on ne refuse que ce qui n'a
 * pas la bonne structure, avec un message lisible.
 *
 * Les champs facultatifs (`enseigne`, `vatNumber`, `phone`) ont pour défaut la
 * chaîne vide et non `undefined` : l'absence se représente d'une seule façon,
 * du formulaire à la colonne Postgres. D'où deux types par corps qui en porte :
 * `XPayload`, ce que l'API lit après validation (défauts posés), et
 * `XPayloadInput`, ce qu'un écran a le droit d'envoyer (défauts facultatifs).
 */

export const updateProfilePayloadSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().default(""),
  /**
   * La case de la société, cochée à l'INSCRIPTION (`/bienvenue`). Seul l'écran
   * d'inscription l'envoie ; « Mes préférences » a ses propres routes
   * (`/me/marketing`).
   */
  marketingConsent: societyConsentAnswerSchema.optional(),
});
export type UpdateProfilePayload = z.infer<typeof updateProfilePayloadSchema>;
export type UpdateProfilePayloadInput = z.input<typeof updateProfilePayloadSchema>;

/**
 * Borne d'un jeton d'identité. Un JWT signé RS256 avec les claims d'Auth0 tient
 * très largement dedans ; au-delà, on refuse avant de faire vérifier une
 * signature sur un corps que personne n'a pu émettre.
 */
const ID_TOKEN_MAX_LENGTH = 8192;

/**
 * La **preuve** qu'on tient la session du compte à rattacher — un `id_token`
 * émis à la boutique. Seule la FORME est vérifiée ici : signature, émetteur,
 * audience et fraîcheur le sont par le port de preuve de l'API.
 */
export const linkLoginMethodPayloadSchema = z.object({
  idToken: z.string().trim().min(1).max(ID_TOKEN_MAX_LENGTH),
});
export type LinkLoginMethodPayload = z.infer<typeof linkLoginMethodPayloadSchema>;

/** Un identifiant de société est un `cuid()` ; la borne ne refuse que l'absurde. */
const WORKSPACE_MAX_LENGTH = 64;

/**
 * Un **patch** des préférences de navigation : seules les clés présentes
 * changent, et il en faut au moins une. `workspace` ne vérifie que la FORME ;
 * qu'il désigne « perso » ou une société de la personne est la règle du
 * domaine. `null` efface le choix.
 */
export const updateNavPrefsPayloadSchema = z
  .object({
    catalogueView: z.enum(["cards", "shelves", "list"]).optional(),
    workspace: z.string().trim().min(1).max(WORKSPACE_MAX_LENGTH).nullable().optional(),
  })
  .refine((patch) => patch.catalogueView !== undefined || patch.workspace !== undefined, {
    message: "au moins une préférence à changer : catalogueView ou workspace",
  });
export type UpdateNavPrefsPayload = z.infer<typeof updateNavPrefsPayloadSchema>;

/**
 * L'identité d'une société à l'ouverture. Aucun champ n'est exigé **ici** :
 * l'agrégat tient le minimum (l'enseigne, le nom d'usage). Forme juridique,
 * SIRET et SIREN restent facultatifs à l'ouverture — un compte se crée souvent
 * chez le client, qui n'a pas ses papiers sous la main — et l'activation les
 * exige.
 */
export const createCompanyPayloadSchema = z.object({
  raisonSociale: z.string().default(""),
  enseigne: z.string().default(""),
  formeJuridique: z.string().default(""),
  siret: z.string().default(""),
  /** SIREN — vide = repris du SIRET quand son préfixe en est un valide. */
  siren: z.string().default(""),
  vatNumber: z.string().default(""),
});
export type CreateCompanyPayload = z.infer<typeof createCompanyPayloadSchema>;
export type CreateCompanyPayloadInput = z.input<typeof createCompanyPayloadSchema>;

/**
 * `POST /me/establishment` — la déclaration de la porte pro : la personne et
 * l'enseigne, en un geste. **Pas d'e-mail** : il reste celui du compte.
 */
export const declareEstablishmentPayloadSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string().default(""),
  enseigne: z.string(),
  /** La case de la société, cochée à l'inscription pro. */
  marketingConsent: societyConsentAnswerSchema.optional(),
});
export type DeclareEstablishmentPayload = z.infer<typeof declareEstablishmentPayloadSchema>;
export type DeclareEstablishmentPayloadInput = z.input<typeof declareEstablishmentPayloadSchema>;

/** Ce que rend `POST /me/establishment` : la société ouverte. */
export interface DeclaredEstablishmentView {
  readonly companyId: string;
}

/**
 * Coordonnées d'un contact — même forme pour le contact principal et les
 * additionnels (le value object `ContactDetails` en tient les vraies règles).
 */
export const contactPayloadSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  fonction: z.string().default(""),
  email: z.string(),
  phone: z.string().default(""),
});
export type ContactPayload = z.infer<typeof contactPayloadSchema>;
export type ContactPayloadInput = z.input<typeof contactPayloadSchema>;

/**
 * Un contact **additionnel** : les mêmes coordonnées, plus son rôle. Le contact
 * principal n'en a pas : c'est le **détenteur**, `owner` par construction.
 */
export const additionalContactPayloadSchema = contactPayloadSchema.extend({
  role: assignableRoleSchema,
});
export type AdditionalContactPayload = z.infer<typeof additionalContactPayloadSchema>;
export type AdditionalContactPayloadInput = z.input<typeof additionalContactPayloadSchema>;

/**
 * Création d'un compte **depuis l'admin** : l'identité de la société, et son
 * contact principal **s'il est déjà connu**. Rattacher le détenteur est un
 * geste à part (`POST :companyId/holder`).
 */
export const adminCreateCompanyPayloadSchema = createCompanyPayloadSchema.extend({
  primaryContact: contactPayloadSchema.optional(),
  /**
   * Prévenir le détenteur par e-mail — oui par défaut. `false` pour une
   * enseigne démarchée depuis la saisie d'une commande : l'accès s'ouvre sans
   * e-mail et attend dans « Accès à remettre ».
   */
  announceHolder: z.boolean().default(true),
});
export type AdminCreateCompanyPayload = z.infer<typeof adminCreateCompanyPayloadSchema>;
export type AdminCreateCompanyPayloadInput = z.input<typeof adminCreateCompanyPayloadSchema>;

/**
 * Bloquer le prélèvement d'une société : la raison seule. Sa borne (1–500)
 * appartient au value object `DirectDebitBlock`, pas à ce schéma.
 */
export const blockDirectDebitPayloadSchema = z.strictObject({ reason: z.string() });
export type BlockDirectDebitPayload = z.infer<typeof blockDirectDebitPayloadSchema>;

/**
 * La remise d'un lien de la main à la main : la société dont on renouvelle
 * l'invitation. Facultative — le serveur prend alors celle que la file
 * affiche ; le corps entier l'est aussi, pour qu'un appelant sans corps ne
 * tombe pas en 400.
 */
export const issuePasswordLinkPayloadSchema = z
  .object({ companyId: z.string().min(1).optional() })
  .optional();
export type IssuePasswordLinkPayload = z.infer<typeof issuePasswordLinkPayloadSchema>;

/** Un lien de mot de passe remis de la main à la main, et son échéance. */
export interface IssuedPasswordLinkView {
  readonly url: string;
  /** ISO. Calculée sur la durée réellement demandée au fournisseur. */
  readonly expiresAt: string;
}
