/** Ajouter une application tierce à la liste. Rend son identifiant. */
export class CreateThirdPartyAppCommand {
  constructor(
    readonly name: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
