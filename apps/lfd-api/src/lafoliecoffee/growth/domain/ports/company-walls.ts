import type { CompanyWall } from "../company-wall.js";

/**
 * **Quelles sociétés cette personne peut-elle voir au journal ?**
 *
 * La croissance le DÉCLARE et `appBootstrap/` le relie : c'est Folie Event qui
 * tient ces accès, et les deux blocs ne se connaissent pas.
 */
export abstract class CompanyWalls {
  /** @param staffUserId la fiche que le garde a résolue, jamais une valeur du client. */
  abstract of(staffUserId: string): Promise<CompanyWall>;
}
