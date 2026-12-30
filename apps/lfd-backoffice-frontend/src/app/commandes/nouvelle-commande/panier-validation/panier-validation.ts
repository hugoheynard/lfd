import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FoldButtonComponent, FoldButtonIconComponent, FoldCalloutComponent } from 'fold-ng';

import type { PanierBlocker, PanierView } from '../panier-blockers';

/**
 * **La validation d'une saisie**, pour tout client : ce qui la retient, chaque
 * refus avec le geste qui le lève, puis le bouton et sa confirmation.
 *
 * La phrase à confirmer est projetée : elle dit où va l'argent, et chaque
 * règlement a la sienne. Les avis qui ne retiennent rien se projettent sous
 * `[notices]`, entre les refus et le bouton.
 */
@Component({
  selector: 'app-panier-validation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldButtonIconComponent, FoldCalloutComponent],
  templateUrl: './panier-validation.html',
  styleUrl: './panier-validation.scss',
  host: { '[class.is-wide]': 'wide()' },
})
export class PanierValidation {
  readonly blockers = input.required<readonly PanierBlocker[]>();
  /** Le devis répond à la saisie à l'écran : c'est son total qui part. */
  readonly ready = input.required<boolean>();
  readonly submitting = input(false);
  readonly label = input('Valider la commande');
  readonly confirmLabel = input('Confirmer');
  /** La vue ouverte, quand le panier en a deux ; `null` : tout est sous les yeux. */
  readonly view = input<PanierView | null>(null);
  /** Les boutons prennent toute la largeur du bloc. */
  readonly wide = input(false);
  /** La confirmation est demandée ; l'appelant la referme quand la saisie change. */
  readonly confirming = model(false);

  readonly confirmed = output();
  readonly changeDate = output();
  readonly retryEstimate = output();
  readonly showView = output<PanierView>();

  protected readonly canPlace = computed(
    () => this.blockers().length === 0 && this.ready() && !this.submitting(),
  );
}
