import type { SeatingRef } from "../subjects/index.js";

/**
 * **Un client que son application a reconnu**, pour un de ses sujets.
 *
 * 🔴 Aucune de ces portes ne vérifie qui appelle : le mur de l'équipe ne s'y
 * applique pas. L'application passe la référence de SON client, tirée de son jeton,
 * jamais celle qu'une requête nomme.
 */
export interface SeatingVisit {
  readonly subject: SeatingRef;
  /** Le début du sujet : la date limite des clients se compte à rebours de lui. */
  readonly startsAt: Date;
}
