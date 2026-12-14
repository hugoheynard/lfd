import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopCompositionPart,
  FolieShopGarmentView,
  FolieShopGarmentVocabulary,
  SetFolieShopGarmentPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';

/** Une ligne de composition en saisie : une fibre et sa part, chacune encore vide. */
export interface CompositionRow {
  readonly fibre: string | null;
  readonly percent: number | null;
}

/** La fiche textile en saisie ; les entretiens par famille (au plus un symbole chacune). */
export interface GarmentDraft {
  readonly composition: readonly CompositionRow[];
  readonly care: Readonly<Record<string, string | null>>;
  readonly weavingCountry: string | null;
  readonly dyeingCountry: string | null;
  readonly makingCountry: string | null;
  readonly recycledPercent: number | null;
}

type CountryField = 'weavingCountry' | 'dyeingCountry' | 'makingCountry';

/** La fiche lue → la saisie : un symbole par famille, selon le vocabulaire. */
export function garmentDraftOf(
  garment: FolieShopGarmentView,
  vocabulary: FolieShopGarmentVocabulary,
): GarmentDraft {
  const familyOf = new Map(vocabulary.careSymbols.map((symbol) => [symbol.code, symbol.family]));
  const care: Record<string, string | null> = {};
  for (const family of vocabulary.careFamilies) {
    care[family.code] = null;
  }
  for (const code of garment.careInstructions) {
    const family = familyOf.get(code);
    if (family !== undefined) {
      care[family] = code;
    }
  }
  const trace = garment.traceability;
  return {
    composition: (garment.composition ?? []).map((part) => ({ ...part })),
    care,
    weavingCountry: trace?.weavingCountry ?? null,
    dyeingCountry: trace?.dyeingCountry ?? null,
    makingCountry: trace?.makingCountry ?? null,
    recycledPercent: trace?.recycledPercent ?? null,
  };
}

/**
 * La saisie → ce que l'API reçoit ; `null` tant qu'une ligne de composition
 * n'a pas sa fibre ou sa part. Sans ligne, la composition n'est pas dite ;
 * sans aucun champ, la traçabilité non plus. La somme à 100 et le doublon de
 * fibre sont jugés par le domaine, dans ses mots.
 */
export function garmentPayloadOf(
  draft: GarmentDraft,
  vocabulary: FolieShopGarmentVocabulary,
): SetFolieShopGarmentPayload | null {
  const parts: FolieShopCompositionPart[] = [];
  for (const row of draft.composition) {
    if (row.fibre === null || row.percent === null) {
      return null;
    }
    parts.push({ fibre: row.fibre, percent: row.percent });
  }
  const careInstructions = vocabulary.careFamilies
    .map((family) => draft.care[family.code] ?? null)
    .filter((code): code is string => code !== null);
  const { weavingCountry, dyeingCountry, makingCountry, recycledPercent } = draft;
  const silent =
    weavingCountry === null &&
    dyeingCountry === null &&
    makingCountry === null &&
    recycledPercent === null;
  return {
    composition: parts.length === 0 ? null : parts,
    careInstructions,
    traceability: silent ? null : { weavingCountry, dyeingCountry, makingCountry, recycledPercent },
  };
}

/**
 * **La fiche textile d'un produit** (`plan-catalogue.md`, § 5.5, § 9.5,
 * § 9.6) : la composition par fibres et parts, l'entretien (un symbole par
 * famille), la traçabilité (pays de tissage, de teinture, de confection ; part
 * recyclée). Tout vient des listes fermées des vocabulaires ; « biologique »
 * n'est pas une fibre et ne se saisit pas. Joue son geste elle-même.
 */
@Component({
  selector: 'app-product-garment-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './product-garment-card.html',
  styleUrl: './product-garment-card.scss',
})
export class ProductGarmentCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly productId = input.required<string>();
  readonly garment = input.required<FolieShopGarmentView>();
  readonly vocabulary = input.required<FolieShopGarmentVocabulary>();
  readonly editable = input(false);

  /** Un geste a été tenté — abouti ou refusé, le produit est à relire. */
  readonly changed = output();

  protected readonly busy = signal(false);
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly draft = signal<GarmentDraft>({
    composition: [],
    care: {},
    weavingCountry: null,
    dyeingCountry: null,
    makingCountry: null,
    recycledPercent: null,
  });

  protected readonly fibreOptions = computed(() => optionsOf(this.vocabulary().fibres));
  protected readonly countryOptions = computed(() => optionsOf(this.vocabulary().countries));
  protected readonly careFamilies = computed(() =>
    this.vocabulary().careFamilies.map((family) => ({
      code: family.code,
      label: family.label,
      options: optionsOf(this.vocabulary().careSymbols.filter((s) => s.family === family.code)),
    })),
  );
  protected readonly total = computed(() =>
    this.draft().composition.reduce((sum, row) => sum + (row.percent ?? 0), 0),
  );
  protected readonly payload = computed(() => garmentPayloadOf(this.draft(), this.vocabulary()));

  constructor() {
    effect(() => this.draft.set(garmentDraftOf(this.garment(), this.vocabulary())));
  }

  addRow(): void {
    this.patch({ composition: [...this.draft().composition, { fibre: null, percent: null }] });
  }

  removeRow(index: number): void {
    this.patch({ composition: this.draft().composition.filter((_, i) => i !== index) });
  }

  setRow(index: number, change: Partial<CompositionRow>): void {
    this.patch({
      composition: this.draft().composition.map((row, i) =>
        i === index ? { ...row, ...change } : row,
      ),
    });
  }

  setCare(family: string, code: string | null): void {
    this.patch({ care: { ...this.draft().care, [family]: code } });
  }

  setCountry(field: CountryField, code: string | null): void {
    this.patch({ [field]: code });
  }

  setRecycled(percent: number | null): void {
    this.patch({ recycledPercent: percent });
  }

  async save(): Promise<void> {
    const payload = this.payload();
    if (payload === null) {
      return;
    }
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Fiche textile enregistrée.',
      fallback: 'La fiche textile n’a pas pu être enregistrée.',
      gesture: () => this.api.setGarment(this.productId(), payload),
      done: () => this.changed.emit(),
    });
  }

  private patch(change: Partial<GarmentDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }
}

function optionsOf(entries: readonly { readonly code: string; readonly label: string }[]) {
  return entries.map((entry) => ({ value: entry.code, label: entry.label }));
}
