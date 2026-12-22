import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FoldButtonComponent, FoldDangerZoneComponent, FoldInlineConfirmComponent } from 'fold-ng';

import type { DeferredTerm } from '@lfd/contracts';

/** Un terme accordé, ou le mandat de prélèvement. */
export type PaymentRemovalKey = DeferredTerm | 'mandate';

/**
 * Un retrait possible, tel que la zone de danger l'affiche.
 *
 * `key` est soit un terme accordé, soit le mandat : une seule liste plutôt que
 * deux blocs, parce que du point de vue du client ce sont les mêmes dégâts —
 * quelque chose qu'il avait ne l'est plus.
 */
export interface PaymentRemoval {
  readonly key: PaymentRemovalKey;
  readonly label: string;
  readonly consequence: string;
  readonly question: string;
  /** Le mot exact à taper pour confirmer. */
  readonly match: string;
}

/**
 * Retirer un moyen de paiement — dans l'onglet Danger, avec les autres gestes
 * qui coûtent au client (décidé par Hugo le 2026-12-22). Rien à retirer, rien à
 * l'écran : une zone rouge toujours affichée cesse d'être lue.
 *
 * Présentation pure : `PaiementSection` sait ce qui se retire et l'exécute.
 */
@Component({
  selector: 'app-payment-removals-zone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDangerZoneComponent, FoldInlineConfirmComponent],
  templateUrl: './payment-removals-zone.html',
  styleUrl: './payment-removals-zone.scss',
})
export class PaymentRemovalsZone {
  readonly actions = input.required<readonly PaymentRemoval[]>();
  readonly busy = input(false);

  /** Le retrait confirmé, le mot tapé. */
  readonly remove = output<PaymentRemovalKey>();
}
