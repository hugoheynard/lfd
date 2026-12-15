/**
 * **Lecture publiée** de la nature « maison », par lot
 * (`restaurants-maison.md`) : la facture et le prélèvement jugent tous les
 * payeurs d'un passage en une requête.
 */
export abstract class InHousePayersReader {
  /** Parmi ces payeurs, ceux qui sont nos restaurants MAINTENANT. */
  abstract inHouseAmong(payerIds: readonly string[]): Promise<ReadonlySet<string>>;
}
