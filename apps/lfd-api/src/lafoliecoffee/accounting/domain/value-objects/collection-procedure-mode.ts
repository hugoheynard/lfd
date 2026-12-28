import { InvalidLegalEntityError } from "../errors/accounting-errors.js";

/**
 * La procédure de prélèvement d'une société. `complete` : les cinq étapes de la
 * banque. `simplified` : une page, où le fichier ne sort qu'en partant.
 */
export type ProcedureMode = "complete" | "simplified";

/** Relit la colonne : un texte en base, tenu par un CHECK. */
export function procedureModeOf(value: string): ProcedureMode {
  if (value === "complete" || value === "simplified") {
    return value;
  }
  throw new InvalidLegalEntityError(
    "Procédure de prélèvement",
    "« complète » ou « simplifiée » — choisissez l'une des deux",
  );
}
