import type { ActivitySlice } from "./activity-slice.js";

/**
 * **Le mur entre sociétés, dans le journal** : les sociétés dont la personne
 * qui lit peut voir les faits. Une liste vide est normale, et ferme.
 *
 * Il ne cache que les familles de {@link WALLED_PREFIXES} ; le reste du
 * journal se lit sous le seul droit `activity`.
 */
export interface CompanyWall {
  readonly visibleCompanyIds: readonly string[];
}

/**
 * Les familles de faits qui appartiennent à une société. Chacun de leurs faits
 * porte `legalEntityId` dans sa charge ; celui qui ne le porterait pas reste
 * caché à tous.
 *
 * Par le préfixe de l'application et non par la liste de ses sujets : un sujet
 * neuf naît caché, sans que personne ait à l'inscrire ici.
 */
export const WALLED_PREFIXES: readonly string[] = ["folie_event_"];

/**
 * Ce qui borne TOUTE lecture du journal, posé par le serveur : une tranche
 * fermée de types, ou le journal entier derrière le mur. Aucune valeur ne dit
 * « tout, sans mur » : l'oublier ne compile pas.
 */
export type JournalBounds = ActivitySlice | CompanyWall;
