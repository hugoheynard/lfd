/**
 * **Le montant facturable d'un bon** — le critère unique de « zéro » (voir
 * `commandes-a-zero-et-offertes.md`, § 3) : le solde une fois posé,
 * le total commandé avant. Le même à l'émission, dans les gestes et au relevé
 * du cycle.
 */
export function billableAmountOf(order: {
  readonly billableTotalCents: number | null;
  readonly totalCents: number;
}): number {
  return order.billableTotalCents ?? order.totalCents;
}
