import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import {
  FOLIE_SHOP_VARIANT_AXES,
  type FolieShopCategoryTemplate,
  type FolieShopParcel,
  type FolieShopVariantAxis,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldFieldsetComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { AXIS_LABELS, knownAxes } from '../data/category-tree';

/** Le colis en cours de saisie : chaque dimension peut manquer. */
export interface ParcelDraft {
  readonly lengthMm: number | null;
  readonly widthMm: number | null;
  readonly heightMm: number | null;
  readonly weightGrams: number | null;
}

export interface TemplateDraft {
  readonly axes: readonly FolieShopVariantAxis[];
  readonly requiresComposition: boolean;
  /** `null` : pas de colis par défaut ; chaque déclinaison déclare le sien. */
  readonly parcel: ParcelDraft | null;
}

const EMPTY_PARCEL: ParcelDraft = {
  lengthMm: null,
  widthMm: null,
  heightMm: null,
  weightGrams: null,
};

export function templateDraftOf(template: FolieShopCategoryTemplate): TemplateDraft {
  return {
    axes: knownAxes(template.requiredAxes),
    requiresComposition: template.requiresComposition,
    parcel: template.defaultParcel === null ? null : { ...template.defaultParcel },
  };
}

/**
 * Le gabarit tel que l'API le reçoit, ou `null` si un colis est demandé sans
 * toutes ses dimensions. Une dimension nulle ou négative part telle quelle :
 * le domaine la refuse, dans ses mots.
 */
export function templateOf(draft: TemplateDraft): FolieShopCategoryTemplate | null {
  let defaultParcel: FolieShopParcel | null = null;
  if (draft.parcel !== null) {
    const { lengthMm, widthMm, heightMm, weightGrams } = draft.parcel;
    if (lengthMm === null || widthMm === null || heightMm === null || weightGrams === null) {
      return null;
    }
    defaultParcel = { lengthMm, widthMm, heightMm, weightGrams };
  }
  return {
    requiredAxes: FOLIE_SHOP_VARIANT_AXES.filter((axis) => draft.axes.includes(axis)),
    requiresComposition: draft.requiresComposition,
    defaultParcel,
  };
}

/**
 * **Le gabarit d'une catégorie** (`plan-catalogue.md`, § 5.3) : ce qu'elle
 * exige d'un produit pour qu'il soit mis en ligne — les axes, une composition
 * — et le colis par défaut que ses déclinaisons reprennent. Changer le gabarit
 * ne dépublie rien : la règle s'applique à la prochaine publication.
 */
@Component({
  selector: 'app-category-template-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldFieldsetComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './category-template-card.html',
  styleUrl: './category-template-card.scss',
})
export class CategoryTemplateCard {
  readonly template = input.required<FolieShopCategoryTemplate>();
  readonly readOnly = input(false);
  readonly saving = input(false);

  readonly save = output<FolieShopCategoryTemplate>();

  protected readonly axes = FOLIE_SHOP_VARIANT_AXES;
  protected readonly axisLabels = AXIS_LABELS;

  /** Publique pour que la spec joue la saisie sans le DOM de fold. */
  readonly draft = signal<TemplateDraft>({ axes: [], requiresComposition: false, parcel: null });

  protected readonly payload = computed(() => templateOf(this.draft()));

  constructor() {
    effect(() => this.draft.set(templateDraftOf(this.template())));
  }

  hasAxis(axis: FolieShopVariantAxis): boolean {
    return this.draft().axes.includes(axis);
  }

  setAxis(axis: FolieShopVariantAxis, on: boolean): void {
    this.draft.update((draft) => ({
      ...draft,
      axes: on
        ? [...draft.axes.filter((a) => a !== axis), axis]
        : draft.axes.filter((a) => a !== axis),
    }));
  }

  setComposition(on: boolean): void {
    this.draft.update((draft) => ({ ...draft, requiresComposition: on }));
  }

  setParcelEnabled(on: boolean): void {
    this.draft.update((draft) => ({
      ...draft,
      parcel: on ? (draft.parcel ?? EMPTY_PARCEL) : null,
    }));
  }

  setParcel(field: keyof ParcelDraft, value: number | null): void {
    this.draft.update((draft) =>
      draft.parcel === null ? draft : { ...draft, parcel: { ...draft.parcel, [field]: value } },
    );
  }

  submit(): void {
    const payload = this.payload();
    if (payload !== null && !this.saving()) {
      this.save.emit(payload);
    }
  }
}
