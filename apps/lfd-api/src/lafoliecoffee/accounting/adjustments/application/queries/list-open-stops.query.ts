/**
 * **« Arrêts ouverts »** — les arrêts sans sort des tournées parties, pour
 * l'onglet des rattrapages (`plan-pointage-avant-facture.md`, § 19).
 * `page` à partir de 1.
 */
export class ListOpenStopsQuery {
  constructor(
    readonly page: number,
    readonly pageSize: number,
  ) {}
}
