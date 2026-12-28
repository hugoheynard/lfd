import type { ActivityQuery, ActivityPageView } from "@lfd/backoffice-contracts";

import type { JournalBounds } from "../company-wall.js";

/**
 * Port de **lecture** du journal. Distinct de `ActivityRecorder` (l'écriture) :
 * ce sont deux surfaces sans rapport, et un écran qui lit n'a aucune raison de
 * pouvoir écrire — la table est append-only, alimentée par les handlers.
 */
export abstract class ActivityJournalReader {
  /**
   * Une page du journal. `actorIds` élargit le filtre `query.actorId` à toutes
   * les références de la même personne (id de fiche, `sub` actuel et anciens) ;
   * `null` = filtre par égalité stricte.
   *
   * `bounds` borne la lecture : une tranche fermée (la tranche fiscale), ou le
   * journal entier derrière le mur entre sociétés. Pages, total et ancre se
   * calculent DANS ces bornes. Obligatoire, et sans valeur « tout » : un
   * lecteur qui l'oublierait lirait les faits des autres sociétés, sans que
   * rien ne rougisse.
   */
  abstract page(
    query: ActivityQuery,
    actorIds: readonly string[] | null,
    bounds: JournalBounds,
  ): Promise<ActivityPageView>;
}
