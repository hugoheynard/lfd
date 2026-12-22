/** Confirme comment règle un client DÉJÀ au compte, sous le droit sociétés. */
export class ChooseInitialCollectionMeansCommand {
  constructor(
    readonly companyId: string,
    readonly means: string,
    readonly staffId: string,
  ) {}
}
