import { Component, computed, input, output, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCheckboxComponent,
  FoldFieldsetComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { sectionsOf, type EventLineDraft, type SupplierFacts } from '../event-line-draft';

/** Le choix « Sans fournisseur » : `null` y voudrait dire « rien de choisi ». */
const NOBODY = '';

/**
 * **Donner un fournisseur à plusieurs lignes** : « tout sauf les plats est pour
 * LFC ». On coche tout, on décoche une rubrique, on choisit.
 */
@Component({
  selector: 'app-event-lines-bulk-bar',
  imports: [
    FoldButtonComponent,
    FoldCheckboxComponent,
    FoldFieldsetComponent,
    FoldListboxComponent,
  ],
  templateUrl: './event-lines-bulk-bar.html',
  styleUrl: './event-lines-bulk-bar.scss',
})
export class EventLinesBulkBar {
  readonly lines = input.required<readonly EventLineDraft[]>();
  readonly selection = input.required<ReadonlySet<string>>();
  readonly suppliers = input.required<readonly SupplierFacts[]>();

  readonly selectionChange = output<ReadonlySet<string>>();
  readonly assigned = output<string | null>();

  protected readonly count = computed(() => this.selection().size);
  protected readonly countLabel = computed(() => {
    const count = this.count();
    if (count === 0) return 'Cochez les lignes à confier au même fournisseur.';
    return count === 1 ? '1 ligne cochée' : `${String(count)} lignes cochées`;
  });
  protected readonly all = computed(() => this.count() === this.lines().length);

  /** Une seule rubrique ferait doublon avec « Toutes les lignes ». */
  protected readonly sections = computed(() => {
    const sections = sectionsOf(this.lines());
    const selection = this.selection();
    return sections.length < 2
      ? []
      : sections.map(({ name, keys }) => {
          const chosen = keys.filter((key) => selection.has(key)).length;
          return {
            name,
            keys,
            label: `${name === '' ? 'Sans rubrique' : name} (${String(keys.length)})`,
            checked: chosen === keys.length,
            partial: chosen > 0 && chosen < keys.length,
          };
        });
  });

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => [
    ...this.suppliers()
      .filter(({ archivedAt }) => archivedAt === null)
      .map(({ id, name }) => ({ value: id, label: name })),
    { value: NOBODY, label: 'Sans fournisseur' },
  ]);
  protected readonly supplier = signal<string | null>(null);

  protected toggleAll(chosen: boolean): void {
    this.selectionChange.emit(new Set(chosen ? this.lines().map(({ key }) => key) : []));
  }

  protected toggleSection(keys: readonly string[], chosen: boolean): void {
    const next = new Set(this.selection());
    for (const key of keys) {
      if (chosen) next.add(key);
      else next.delete(key);
    }
    this.selectionChange.emit(next);
  }

  protected assign(): void {
    const supplier = this.supplier();
    if (supplier !== null && this.count() > 0) {
      this.assigned.emit(supplier === NOBODY ? null : supplier);
    }
  }
}
