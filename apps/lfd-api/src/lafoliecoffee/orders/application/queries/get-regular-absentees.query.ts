/**
 * Query **staff** : les comptes au rythme régulier qui n'ont pas commandé pour
 * un jour de service — la liste qu'on appelle le soir.
 */
export class GetRegularAbsenteesQuery {
  constructor(
    readonly day: string,
    readonly minDaysPerWeek: number,
    readonly weeks: number,
  ) {}
}
