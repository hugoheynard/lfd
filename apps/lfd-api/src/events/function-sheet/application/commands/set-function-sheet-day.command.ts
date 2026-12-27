/** **Changer le jour d'une fiche** : le dossier de production où elle s'imprime. */
export class SetFunctionSheetDayCommand {
  constructor(
    readonly eventId: string,
    readonly sheetId: string,
    /** `AAAA-MM-JJ`, un des jours de l'événement. */
    readonly day: string,
  ) {}
}
