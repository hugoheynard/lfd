import { z } from "zod";

import { orderSaleUnitSchema } from "@lfd/contracts";
import { RESUPPLY_TARGETS, type ResupplyTarget } from "./site-resupply.js";

/**
 * **Le brouillon d'un réassort du fournil** (Hugo, 2026-10-28 : « j'ai besoin
 * d'un enregistrer comme brouillon ») — plan
 * `documentation/reassort-boutiques/commander.md`.
 *
 * Une composition gardée AU SERVEUR, retrouvée depuis n'importe quel poste du
 * fournil, et qui ne devient un réassort qu'à l'envoi. À part de la demande en
 * cours du comptoir comme des réassorts envoyés : elle n'a pas de journée —
 * celle-ci se calcule à l'envoi, depuis la visée.
 */

/**
 * Une ligne : un article du catalogue et sa quantité, sans libellé — l'écran
 * le lit au catalogue. `saleUnit` (lot L2b-1) : l'unité de la quantité, des
 * grammes si `weight` ; absente, la ligne se lit à la pièce (tout brouillon
 * d'avant). À l'envoi, elle doit être celle du catalogue.
 *
 * `quantity` : un nombre, sa FORME seulement — l'entier ≥ 1 est la règle du
 * domaine (`InvalidRequestedQuantityError`), comme pour toutes les quantités
 * du réassort (une seule convention depuis le 2026-11-03 ; ce schéma était
 * le seul à la resserrer, et son refus ne nommait pas le cas).
 */
export const bakehouseResupplyDraftLineSchema = z
  .object({
    sku: z.string().trim().min(1),
    quantity: z.number(),
    saleUnit: orderSaleUnitSchema.optional(),
  })
  .strict();
export type BakehouseResupplyDraftLine = z.infer<typeof bakehouseResupplyDraftLineSchema>;

/**
 * Ce qu'un enregistrement envoie : le contenu ENTIER du brouillon, qui
 * remplace le précédent. `siteId` et au moins une ligne sont exigés : un
 * brouillon vide, ou sans point, ne se retrouverait pas.
 */
export const saveBakehouseResupplyDraftSchema = z
  .object({
    siteId: z.string().trim().min(1),
    target: z.enum(RESUPPLY_TARGETS),
    /** Son nom (R1g) ; `null` ou vide : sans nom. */
    name: z.string().nullable(),
    /**
     * L'heure d'arrivée voulue, `HH:MM` (H1) : facultative sur le brouillon,
     * exigée à l'envoi d'un `tomorrow`, refusée sur un `asap`. Absente : aucune.
     */
    arrivalBy: z.string().nullable().optional(),
    lines: z.array(bakehouseResupplyDraftLineSchema).min(1).max(200),
  })
  .strict();
export type SaveBakehouseResupplyDraftPayload = z.infer<typeof saveBakehouseResupplyDraftSchema>;

/**
 * `POST /admin/bakehouse-resupplies/drafts` — le premier enregistrement. `key`
 * est fournie par l'écran, une par ouverture du panneau (C-C, 2026-11-02) :
 * elle devient l'identifiant du brouillon, et un second enregistrement avec
 * la même clé rend le brouillon déjà écrit ; prise par le brouillon d'un autre
 * point, elle est refusée (409).
 */
export const createBakehouseResupplyDraftSchema = saveBakehouseResupplyDraftSchema
  .extend({ key: z.string().trim().min(1).max(64) })
  .strict();
export type CreateBakehouseResupplyDraftPayload = z.infer<
  typeof createBakehouseResupplyDraftSchema
>;

/**
 * `PUT /admin/bakehouse-resupplies/drafts/:draftId` et
 * `POST …/drafts/:draftId/send` : le contenu, plus la version LUE — deux
 * postes qui reprennent le même brouillon ne s'écrasent pas (409).
 */
export const updateBakehouseResupplyDraftSchema = saveBakehouseResupplyDraftSchema
  .extend({ version: z.number().int().positive() })
  .strict();
export type UpdateBakehouseResupplyDraftPayload = z.infer<
  typeof updateBakehouseResupplyDraftSchema
>;

/** `POST …/drafts/:draftId/discard` : la version lue. */
export const discardBakehouseResupplyDraftSchema = z
  .object({ version: z.number().int().positive() })
  .strict();
export type DiscardBakehouseResupplyDraftPayload = z.infer<
  typeof discardBakehouseResupplyDraftSchema
>;

/** Un brouillon ouvert, tel que la carte le liste puis le reprend. */
export interface BakehouseResupplyDraftView {
  readonly id: string;
  readonly version: number;
  readonly siteId: string;
  readonly target: ResupplyTarget;
  readonly name: string | null;
  /** L'heure d'arrivée voulue, `HH:MM`, ou `null` (H1). */
  readonly arrivalBy: string | null;
  /**
   * L'heure d'arrivée que le point du brouillon demande pour demain (H-D3),
   * proposée quand le brouillon n'en a pas ; `null` : incalculable.
   */
  readonly suggestedArrivalBy: string | null;
  readonly lines: readonly BakehouseResupplyDraftLine[];
  /** Le dernier enregistrement : son auteur (nom figé) et son instant ISO. */
  readonly savedByName: string;
  readonly savedAt: string;
}

/** `POST …/drafts` (création) et `PUT …/drafts/:draftId` : l'identité et la version écrite. */
export interface SavedBakehouseResupplyDraftResponse {
  readonly id: string;
  readonly version: number;
}
