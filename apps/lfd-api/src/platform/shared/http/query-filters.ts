import { z } from "zod";

/*
 * Les briques des filtres de route. Une route les compose d'un bloc :
 * `z.strictObject({ companyId: idFilter.optional() })`, passé à `ZodQuery`.
 */

const ID_EXPECTED = "identifiant attendu, une seule fois et non vide";

/**
 * Un identifiant. Rendu facultatif par `.optional()`, il refuse encore le vide :
 * `?companyId=` est un filtre oublié, pas une demande de tout lire.
 */
export const idFilter = z.string({ error: ID_EXPECTED }).trim().min(1, ID_EXPECTED);

/** Un oui / non, `false` s'il est absent. */
export const flagFilter = z
  .enum(["true", "false"], { error: "`true` ou `false` attendu" })
  .default("false")
  .transform((value) => value === "true");

/**
 * Afficher un fichier (`1`) au lieu de l'enregistrer (`0`, le défaut).
 *
 * La VALEUR décide, jamais la présence : un drapeau qui dit oui quand on écrit
 * non est pire que pas de drapeau.
 */
export const inlineFilter = z
  .enum(["0", "1"], { error: "`0` ou `1` attendu" })
  .default("0")
  .transform((value) => value === "1");

/** Un jour du calendrier, `AAAA-MM-JJ` ; un 30 février est refusé. */
export const dayFilter = z.iso.date({ error: "jour attendu au format AAAA-MM-JJ" });

/** Un instant ISO, en UTC ou avec son décalage. */
export const instantFilter = z.iso.datetime({
  offset: true,
  error: "instant attendu au format ISO, par exemple 2026-01-31T23:00:00.000Z",
});
