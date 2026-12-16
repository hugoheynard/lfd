import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import type {
  AddFolieShopLandedCostPayload,
  FolieShopLandedCostAllocation,
  FolieShopLandedCostKind,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { COST_ALLOCATION_LABELS, COST_KIND_LABELS } from '../data/landed-cost-words';
import { minorUnitsOf } from '../data/minor-units';

const ALLOCATION_HINTS: Readonly<Record<FolieShopLandedCostAllocation, string>> = {
  value: 'Un article cher en porte plus : la douane, l’assurance.',
  pieces: 'Chaque pièce en porte autant : un forfait de manutention.',
};

/** L'euro a deux décimales : le montant part en centimes. */
const EURO_EXPONENT = 2;

/**
 * **Saisir un frais d'approche** (`plan-stock.md`, § 4.5), connu avant la
 * réception du conteneur ou après. Aucun appel : la carte envoie, et vide la
 * saisie quand le frais est passé.
 */
@Component({
  selector: 'app-landed-cost-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldInputComponent, FoldListboxComponent],
  templateUrl: './landed-cost-form.html',
  styleUrl: './landed-cost-form.scss',
})
export class LandedCostForm {
  readonly busy = input(false);
  readonly submitted = output<AddFolieShopLandedCostPayload>();

  protected readonly kinds = optionsOf(COST_KIND_LABELS);
  protected readonly allocations = optionsOf(COST_ALLOCATION_LABELS);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly kind = signal<FolieShopLandedCostKind>('freight');
  readonly allocation = signal<FolieShopLandedCostAllocation>('value');
  readonly amount = signal('');
  readonly invoiceReference = signal('');

  protected readonly allocationHint = computed(() => ALLOCATION_HINTS[this.allocation()]);
  private readonly amountCents = computed(() => minorUnitsOf(this.amount(), EURO_EXPONENT));
  protected readonly amountErrors = computed(() =>
    this.amount().trim() === '' || this.amountCents() !== null
      ? []
      : [
          {
            kind: 'amount',
            message: 'Un montant en euros, avec deux chiffres au plus après la virgule.',
          },
        ],
  );
  readonly canAdd = computed(() => (this.amountCents() ?? 0) > 0 && !this.busy());

  submit(): void {
    const amountCents = this.amountCents();
    if (amountCents === null || !this.canAdd()) {
      return;
    }
    this.submitted.emit({
      kind: this.kind(),
      amountCents,
      invoiceReference: this.invoiceReference().trim() || null,
      allocation: this.allocation(),
    });
  }

  /** Le frais est passé : le suivant se saisit à neuf. */
  clear(): void {
    this.amount.set('');
    this.invoiceReference.set('');
  }
}

function optionsOf<K extends string>(
  labels: Readonly<Record<K, string>>,
): readonly FoldSelectOption<K>[] {
  return (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value] }));
}
