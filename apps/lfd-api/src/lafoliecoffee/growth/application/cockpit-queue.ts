import type { LeadScoreView } from "@lfd/backoffice-contracts";

import type { ArchivedCompaniesReader } from "../domain/ports/archived-companies.reader.js";
import type { LeadScoreReader } from "../domain/ports/lead-score.reader.js";

/** Taille de la queue cockpit — « les 5 meilleurs coups du jour ». */
const COCKPIT_SIZE = 5;

/**
 * La queue que le cockpit affiche : la lecture et la trace de l'affichage la
 * prennent ici toutes deux, pour que l'on inscrive ce qui a été montré.
 *
 * Le read-model date du dernier recompute : un compte supprimé depuis y est
 * encore. Il sort du cockpit dès sa suppression, quitte à montrer un coup de
 * moins jusqu'au prochain passage du cron.
 */
export async function cockpitQueue(
  reader: LeadScoreReader,
  archivedCompanies: ArchivedCompaniesReader,
): Promise<LeadScoreView[]> {
  const leads = await reader.topPlays(COCKPIT_SIZE);
  const archived = await archivedCompanies.among(
    leads.flatMap((lead) => (lead.subjectType === "company" ? [lead.subjectId] : [])),
  );
  return leads.filter((lead) => lead.subjectType !== "company" || !archived.has(lead.subjectId));
}
