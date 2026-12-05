import type { WithoutMoneyRegime } from "@lfd/contracts";

/**
 * **Quelles commandes n'ont pas d'argent** (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.6) : ce que la liste des
 * propositions lit pour qu'une carte et sa validation disent « sans argent »
 * au lieu de « la facture suivra ». Port étroit : il ne dit rien d'autre de
 * la commande.
 */
export abstract class WithoutMoneyRegimesReader {
  /** Parmi ces commandes, les offertes et les internes, avec leur régime ; les autres sont absentes. */
  abstract regimesAmong(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, WithoutMoneyRegime>>;
}
