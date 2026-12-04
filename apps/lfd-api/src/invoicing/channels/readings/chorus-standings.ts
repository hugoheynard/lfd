import type { ChorusDepositStanding } from "../../documents/domain/services/public-invoice-due.js";

/**
 * **L'état Chorus de plusieurs pièces** — le journal de dépôt réduit à ses
 * dates, ce que `effectiveDueOn` lit. Le lot est la page que l'appelant
 * affiche, jamais l'historique : une requête, quel que soit le nombre de
 * pièces. Une pièce sans dépôt noté est absente de la carte.
 */
export abstract class ChorusStandings {
  abstract of(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, ChorusDepositStanding>>;
}
