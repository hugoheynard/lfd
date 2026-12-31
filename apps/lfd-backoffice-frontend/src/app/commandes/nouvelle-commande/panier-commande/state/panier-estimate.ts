import { computed } from '@angular/core';

import { exceededSummaryOf, itemLimitNoticesOf } from '../../item-limits';
import { isBlockingRefusal, planArrestNoteOf } from '../../order-estimate';
import { estimatedLines, estimateRowsOf, estimateSummary } from '../../estimate-rows';
import type { PanierEntry } from './panier-entry';
import type { PanierInputs } from './panier-inputs';

/**
 * **Ce que l'estimation du serveur dit au panier.** Aucun montant n'est calculé ici : les
 * recopier donnerait deux règles d'arrondi, donc un écart d'un centime devant le client.
 */
export class PanierEstimate {
  constructor(
    private readonly inputs: Pick<
      PanierInputs,
      'cart' | 'draft' | 'pickups' | 'estimate' | 'payerIsPublic' | 'payerIsInHouse'
    >,
    private readonly entry: PanierEntry,
  ) {}

  readonly amounts = computed(() => this.inputs.estimate()?.amounts ?? null);
  readonly cutoff = computed(() => this.inputs.estimate()?.cutoff ?? null);
  readonly refusal = computed(() => this.inputs.estimate()?.refusal ?? null);

  /**
   * Le détail des montants, par la règle de toute commande (`orderTotalRows`) : au
   * compte le seul HT, au lien TVA et TTC. `null` sans estimation.
   */
  readonly totalRows = computed(() =>
    estimateRowsOf(this.amounts(), {
      settlement: this.inputs.draft().settlement(),
      method: this.entry.fulfillment().method,
      pickupAddressId: this.entry.fulfillment().pickupAddressId,
      pickups: this.inputs.pickups(),
    }),
  );

  /** « 7 articles · Total HT … » au compte, « … Total TTC … » au lien. */
  readonly summary = computed(() =>
    estimateSummary(this.inputs.cart().itemCount(), this.totalRows()),
  );

  /** Les lignes au prix de l'estimation, prix barré compris, quand elle est là. */
  readonly lines = computed(() => estimatedLines(this.inputs.cart().pricedLines(), this.amounts()));

  /** Le mot de chaque ligne fermée par la limite de son produit, par SKU. */
  readonly limitNotices = computed(() => itemLimitNoticesOf(this.cutoff()));

  /**
   * « Des produits ont dépassé leur limite… » : les lignes que l'équipe peut passer
   * outre, nommées ensemble en tête, ou `null` s'il n'y en a pas.
   */
  readonly exceededSummary = computed(() =>
    exceededSummaryOf(
      this.lines().filter((line) => this.limitNotices().get(line.sku)?.kind === 'exceeded'),
      this.inputs.draft().requestedDate(),
    ),
  );

  /** Ce que la passation jugera sous verrou : dit, sans retenir la validation. */
  readonly warnings = computed(() => {
    const refusal = this.refusal();
    const soft = refusal !== null && !isBlockingRefusal(refusal) ? [refusal] : [];
    return [...soft, ...(this.inputs.estimate()?.warnings ?? [])].map((notice) => notice.message);
  });

  /** L'heure limite est passée et le plan attend : ce que devient la commande. */
  readonly planArrestNote = computed(() =>
    planArrestNoteOf(
      this.cutoff(),
      this.inputs.draft().settlement() === 'link' &&
        !this.inputs.payerIsPublic() &&
        !this.inputs.payerIsInHouse(),
    ),
  );
}
