import { z } from "zod";

/**
 * ── LES APPLICATIONS TIERCES : la liste réglable ────────────────────────────
 *
 * Réglages › Applications tierces, sous `lfc_order_settings`
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.2).
 * Une application ne s'efface pas : elle s'archive, et se désarchive. Deux noms
 * égaux sans casse ni espaces sont refusés (`409`), archivés compris.
 *
 * Le contrat ne tient que la forme ; longueur et blancs sont jugés par le
 * domaine (1 à 60 caractères, rognés).
 */

/** `GET admin/third-party-apps` — `archived=true` montre aussi les archivées. */
export const thirdPartyAppsQuerySchema = z.strictObject({
  archived: z.enum(["true", "false"], { error: "`true` ou `false` attendu" }).optional(),
});
export type ThirdPartyAppsQuery = z.infer<typeof thirdPartyAppsQuerySchema>;

/** `POST admin/third-party-apps` et `PUT admin/third-party-apps/:appId` — le nom. */
export const thirdPartyAppNamePayloadSchema = z.strictObject({
  name: z.string(),
});
export type ThirdPartyAppNamePayload = z.infer<typeof thirdPartyAppNamePayloadSchema>;

export interface ThirdPartyAppView {
  readonly id: string;
  readonly name: string;
  /** `null` : proposée à la saisie du comptoir. */
  readonly archivedAt: string | null;
}

/** Par nom, sans casse. */
export interface ThirdPartyAppsView {
  readonly apps: readonly ThirdPartyAppView[];
}

/** La réponse de la création : l'identifiant de l'application. */
export interface ThirdPartyAppCreatedView {
  readonly id: string;
}
