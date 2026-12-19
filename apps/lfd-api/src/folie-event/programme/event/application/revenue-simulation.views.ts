/**
 * La simulation de recette d'un événement, pour l'équipe. Aucun écran ne la
 * lit encore : elle reste au bloc, hors des contrats.
 */
export interface FolieEventRevenueSimulationView {
  /** L'instant auquel l'échelle a été lue. */
  readonly at: string;
  readonly revenueCents: number;
  readonly ticketTypes: readonly {
    readonly id: string;
    readonly name: string;
    readonly seats: number;
    /** Le taux résolu (`resolveVatRate`), en pourcentage ; `null` : aucun n'est posé. */
    readonly vatRatePercent: number | null;
    readonly revenueCents: number;
    readonly slices: readonly {
      readonly count: number;
      readonly priceCents: number;
      /** `base`, `step:<id>` ou `manual:<id>`. */
      readonly rule: string;
    }[];
  }[];
}
