import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH } from '@lfd/contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldTextareaComponent } from 'fold-ng';

import type { DraftStore } from '../draft.store';

/**
 * **Passer outre la limite d'un produit** : les produits qui l'ont passée, réunis
 * (Hugo, 2026-11-23) — un seul geste et un seul motif pour toutes ces lignes,
 * sans aller chercher chacune dans la liste. Le même pour un pro et un particulier.
 */
@Component({
  selector: 'app-limit-override',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldTextareaComponent],
  templateUrl: './limit-override.html',
  styleUrl: './limit-override.scss',
})
export class LimitOverride {
  /** « Des produits ont dépassé leur limite… », ou `null` : rien à passer outre. */
  readonly summary = input.required<string | null>();
  readonly draft = input.required<DraftStore>();

  protected readonly hint = computed(
    () =>
      `Obligatoire, consigné sur la commande. ${String(this.draft().itemLimitReason().trim().length)} / ${String(ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH)} caractères.`,
  );
}
