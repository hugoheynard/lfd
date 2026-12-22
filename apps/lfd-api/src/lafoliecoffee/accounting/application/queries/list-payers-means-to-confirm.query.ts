/** Les clients au compte d'une entité dont personne n'a choisi le moyen. */
export class ListPayersMeansToConfirmQuery {
  constructor(readonly legalEntityId: string) {}
}
