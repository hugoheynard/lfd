import { DOSSIER_PUBLIC_PICKUP_LAYOUTS } from "@lfd/backoffice-contracts";
import { z } from "zod";

import {
  DOSSIER_PARTS,
  type DossierCopies,
  type DossierPart,
  type DossierSelection,
  MAX_DOSSIER_COPIES,
} from "../domain/services/day-dossier-selection.js";

/**
 * **La sélection d'un tirage du dossier, lue dans l'URL** — la forme
 * seulement ; que la commande ou le rayon soit au dossier, c'est le domaine
 * qui le dit (`DossierSelectionUnknownError`).
 *
 * - `parts` et `orders` : une liste séparée par des virgules, ou le
 *   paramètre répété (`?orders=a&orders=b`) — un identifiant ne porte pas de
 *   virgule ;
 * - `groups` : le paramètre **répété** seulement, sans découpe : un libellé
 *   de rayon est un nom écrit au référentiel, et peut en porter une.
 *
 * - `copies` : `partie:nombre`, séparés par des virgules
 *   (`?copies=deliveryNotes:3,orders:2`) ; une partie absente garde son
 *   nombre par défaut.
 * - `layout` : `sheets` ou `table`, le format des retraits particuliers
 *   forcé pour ce tirage ; absent, celui de la maison.
 *
 * Un paramètre absent vaut « tout » (`parts` : les parties réglées pour la
 * maison) ; présent mais vide, il est refusé — une
 * fenêtre qui n'a rien coché n'a rien à imprimer.
 */
const listed = z
  .union([z.string(), z.array(z.string())])
  .transform((raw) => (Array.isArray(raw) ? raw : [raw]));

const commaListed = listed
  .transform((values) =>
    values
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter((value) => value !== ""),
  )
  .pipe(z.array(z.string()).min(1, "la liste ne peut pas être vide"));

const partSchema = z.enum(DOSSIER_PARTS);

/** Le nombre d'exemplaires d'une partie : un entier de 1 au plafond. */
export const dossierCopyCountSchema = z
  .number()
  .int("un nombre d'exemplaires est un entier")
  .min(1, "au moins un exemplaire")
  .max(MAX_DOSSIER_COPIES, `au plus ${String(MAX_DOSSIER_COPIES)} exemplaires`);

/** Les exemplaires par partie, chaque partie au plus une fois. */
export const dossierCopiesSchema = z
  .partialRecord(partSchema, dossierCopyCountSchema)
  .transform((copies): DossierCopies => copies);

const copyEntrySchema = z
  .string()
  .regex(/^[A-Za-z]+:\d+$/u, "une entrée s'écrit partie:nombre")
  .transform((entry) => {
    const [part = "", count = ""] = entry.split(":");
    return [part, Number(count)] as const;
  })
  .pipe(z.tuple([partSchema, dossierCopyCountSchema]));

const copiesListed = commaListed
  .pipe(z.array(copyEntrySchema))
  .refine(
    (entries) => new Set(entries.map(([part]) => part)).size === entries.length,
    "une partie n'a qu'un nombre d'exemplaires",
  )
  .transform((entries) => Object.fromEntries(entries))
  .pipe(dossierCopiesSchema);

export const dossierSelectionQuerySchema = z.object({
  parts: commaListed.pipe(z.array(partSchema)).optional(),
  groups: listed
    .transform((values) => values.filter((value) => value.trim() !== ""))
    .pipe(z.array(z.string()).min(1, "la liste ne peut pas être vide"))
    .optional(),
  orders: commaListed.optional(),
  copies: copiesListed.optional(),
  layout: z.enum(DOSSIER_PUBLIC_PICKUP_LAYOUTS).optional(),
});

export type DossierSelectionQuery = z.infer<typeof dossierSelectionQuerySchema>;

/** La sélection du domaine : un paramètre absent vaut « tout », et `parts` absent, les parties de la maison. */
export function dossierSelectionOf(query: DossierSelectionQuery): DossierSelection {
  return {
    parts: query.parts === undefined ? "house" : new Set<DossierPart>(query.parts),
    groups: query.groups === undefined ? "all" : new Set(query.groups),
    orders: query.orders === undefined ? "all" : new Set(query.orders),
    ...(query.copies === undefined ? {} : { copies: query.copies }),
    ...(query.layout === undefined ? {} : { layout: query.layout }),
  };
}
