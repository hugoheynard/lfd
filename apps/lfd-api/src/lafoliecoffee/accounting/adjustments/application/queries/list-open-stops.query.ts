/**
 * **« Arrêts ouverts »** — les arrêts sans sort des tournées parties, pour
 * l'onglet des rattrapages (`le-pointage-et-les-rattrapages.md`).
 * `page` à partir de 1.
 */
export class ListOpenStopsQuery {
  constructor(
    readonly page: number,
    readonly pageSize: number,
    /** Le client cherché ; `null` : tous. */
    readonly search: string | null = null,
  ) {}
}
