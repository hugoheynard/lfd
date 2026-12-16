import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type {
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import { FoldListboxComponent, type FoldSelectOption } from 'fold-ng';

import { activeBins, LOCATION_KIND_LABELS } from '../data/stock-places';

/**
 * **Choisir un emplacement, et au besoin une adresse** — la brique commune des
 * écrans du stock (`documentation/folie-shop/plan-stock.md`, § 5.1–5.2).
 *
 * L'écran lui donne les emplacements **en service, tous** : l'en-ligne
 * propose les adresses de son entrepôt, qu'il faut donc connaître même quand
 * `kinds` ne le propose pas. Changer d'emplacement vide l'adresse. Aucun appel.
 */
@Component({
  selector: 'app-stock-place-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent],
  templateUrl: './stock-place-picker.html',
  styleUrl: './stock-place-picker.scss',
})
export class StockPlacePicker {
  readonly locations = input.required<readonly FolieShopStockLocationView[]>();
  /** Les sortes d'emplacement proposées ; absent : toutes. */
  readonly kinds = input<readonly FolieShopStockLocationKind[] | null>(null);
  readonly label = input('Emplacement');
  /** Proposer aussi une adresse. */
  readonly withBin = input(false);
  /** Ce que dit le champ d'adresse tant que rien n'est choisi. */
  readonly binPlaceholder = input('Choisir une adresse');
  /** L'adresse peut rester vide, et s'effacer. */
  readonly binClearLabel = input<string | null>(null);

  readonly locationId = model<string | null>(null);
  readonly binId = model<string | null>(null);

  protected readonly locationOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const kinds = this.kinds();
    return this.locations()
      .filter((location) => kinds === null || kinds.includes(location.kind))
      .map(({ id, kind, name }) => ({
        value: id,
        label: `${name} — ${LOCATION_KIND_LABELS[kind]}`,
      }));
  });

  protected readonly binOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const location = this.locations().find(({ id }) => id === this.locationId());
    return location === undefined
      ? []
      : activeBins(location, this.locations()).map(({ id, code }) => ({ value: id, label: code }));
  });

  chooseLocation(id: string): void {
    if (id === this.locationId()) {
      return;
    }
    this.binId.set(null);
    this.locationId.set(id);
  }
}
