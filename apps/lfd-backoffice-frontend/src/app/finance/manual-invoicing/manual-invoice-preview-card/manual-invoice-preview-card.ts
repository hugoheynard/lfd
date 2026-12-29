import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { ManualInvoiceCalculation } from '../manual-invoice-calculation/manual-invoice-calculation';
import type { ManualInvoicePreview } from '../manual-invoice-preview';

/**
 * **L'aperçu d'une saisie libre** : ce qui manque, le calcul en vol, les
 * totaux rendus par le serveur, ou son refus tel qu'il le dit.
 */
@Component({
  selector: 'app-manual-invoice-preview-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
    ManualInvoiceCalculation,
  ],
  templateUrl: './manual-invoice-preview-card.html',
  styleUrl: './manual-invoice-preview-card.scss',
})
export class ManualInvoicePreviewCard {
  readonly preview = input.required<ManualInvoicePreview>();
}
