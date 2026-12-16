import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { FolieShopPackingListColumns } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

type ColumnKey = keyof FolieShopPackingListColumns;
export type ColumnsDraft = Readonly<Record<ColumnKey, string | null>>;

interface ColumnField {
  readonly key: ColumnKey;
  readonly label: string;
  readonly required: boolean;
  readonly hint?: string;
}

const FIELDS: readonly ColumnField[] = [
  { key: 'carton', label: 'Numéro du carton', required: true },
  { key: 'pieces', label: 'Nombre de pièces', required: true },
  {
    key: 'code',
    label: 'Code de l’article',
    required: false,
    hint: 'Notre référence (FS-…) ou le code-barres.',
  },
  {
    key: 'supplierReference',
    label: 'Référence du modèle chez le fournisseur',
    required: false,
    hint: 'À défaut de code, avec la taille et la couleur.',
  },
  { key: 'size', label: 'Taille', required: false },
  { key: 'colour', label: 'Couleur', required: false },
];

const NO_COLUMNS: ColumnsDraft = {
  carton: null,
  pieces: null,
  code: null,
  supplierReference: null,
  size: null,
  colour: null,
};

/**
 * **Dire quelle colonne porte quoi** dans la liste d'un fournisseur
 * (`plan-stock.md`, § 4.4 bis). Une fois l'import confirmé, l'API retient ce
 * choix pour lui. Sans les en-têtes du fichier — l'API ne les rend pas quand
 * elle refuse les colonnes retenues — les noms se tapent.
 */
@Component({
  selector: 'app-packing-columns-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent, FoldListboxComponent],
  templateUrl: './packing-columns-form.html',
  styleUrl: './packing-columns-form.scss',
})
export class PackingColumnsForm {
  /** Les en-têtes lus du fichier ; `null` : inconnus, on tape. */
  readonly headers = input.required<readonly string[] | null>();
  readonly initial = input<FolieShopPackingListColumns | null>(null);
  readonly busy = input(false);
  readonly submitted = output<FolieShopPackingListColumns>();

  protected readonly fields = FIELDS;
  readonly draft = linkedSignal<ColumnsDraft>(() => this.initial() ?? NO_COLUMNS);
  protected readonly options = computed<readonly FoldSelectOption<string>[] | null>(() => {
    const headers = this.headers();
    return headers === null
      ? null
      : [...new Set(headers)]
          .filter((header) => header !== '')
          .map((header) => ({ value: header, label: header }));
  });

  /** Ce qui manque au choix ; `null` s'il peut partir. */
  readonly problem = computed(() => {
    const { carton, pieces, code, supplierReference } = this.draft();
    if (carton === null || pieces === null) {
      return 'Désignez le numéro du carton et le nombre de pièces.';
    }
    if (code === null && supplierReference === null) {
      return 'Désignez le code de l’article, ou la référence du modèle.';
    }
    const named = Object.values(this.draft()).filter((name) => name !== null);
    return new Set(named).size === named.length
      ? null
      : 'La même colonne est désignée deux fois : chaque information a la sienne.';
  });

  choose(key: ColumnKey, name: string | null): void {
    this.draft.update((draft) => ({ ...draft, [key]: name?.trim() ? name.trim() : null }));
  }

  submit(): void {
    const { carton, pieces, ...optional } = this.draft();
    if (carton !== null && pieces !== null && this.problem() === null && !this.busy()) {
      this.submitted.emit({ carton, pieces, ...optional });
    }
  }
}
