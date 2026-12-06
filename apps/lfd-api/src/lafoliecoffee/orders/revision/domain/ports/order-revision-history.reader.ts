import type { OrderClientele, OrderRevisionChange } from "@lfd/contracts";
import type { ReplacedCompositionView } from "@lfd/backoffice-contracts";

/**
 * Une modification telle que l'historique la garde (`public.order_revision`).
 * L'auteur staff est la fiche (`staffId`), nommée par l'annuaire du staff ; le
 * client est nommé par l'adaptateur, qui lit son propre bloc.
 */
export interface RecordedOrderRevision {
  readonly replacedRevision: number;
  readonly revisedAt: Date;
  readonly author:
    | { readonly kind: "customer"; readonly name: string | null }
    | { readonly kind: "staff"; readonly staffId: string | null };
  readonly changes: readonly OrderRevisionChange[];
  readonly totalBeforeCents: number;
  readonly totalAfterCents: number;
  /** `null` : une révision gardée avant que le HT le soit. */
  readonly pretaxBeforeCents: number | null;
  readonly pretaxAfterCents: number | null;
  /** La clientèle de la commande ; `null` sur une commande d'avant la colonne. */
  readonly clientele: OrderClientele | null;
  /** `null` : le JSON de la composition ne se relit pas. */
  readonly replaced: ReplacedCompositionView | null;
}

/**
 * Port de **lecture** des versions précédentes d'une commande (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — la plus
 * récente en tête. Séparé du port d'écriture de la révision (ISP) : seul le
 * détail staff le lit.
 *
 * `null` = la commande n'existe pas ; une commande jamais modifiée rend `[]`.
 */
export abstract class OrderRevisionHistoryReader {
  abstract historyOf(orderId: string): Promise<readonly RecordedOrderRevision[] | null>;
}
