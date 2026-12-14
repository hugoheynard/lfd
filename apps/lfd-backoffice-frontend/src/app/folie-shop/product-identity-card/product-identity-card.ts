import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopLocalizedInput,
  FolieShopProductView,
  SetFolieShopProductionReferencePayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';

type ProductionReference = SetFolieShopProductionReferencePayload['productionReference'];

/**
 * Une référence de modèle saisie → ce que l'API reçoit : une référence vide
 * efface (`null`), un atelier vide n'en est pas un.
 */
export function productionReferenceOf(reference: string, workshop: string): ProductionReference {
  const ref = reference.trim();
  if (ref === '') {
    return null;
  }
  const shop = workshop.trim();
  return { reference: ref, workshop: shop === '' ? null : shop };
}

/**
 * **L'identité d'un produit** (`plan-catalogue.md`, § 5.4) : son nom dans les
 * trois langues, sa catégorie et sa référence de modèle (ce que la Folie Shop
 * produit : patron, fiche technique, atelier).
 *
 * L'arbre des catégories ne se lit qu'au geste « Changer de catégorie » : la
 * fiche tient ses trois appels d'ouverture (§ 8.0), et l'API ne rend pas le
 * nom de la catégorie avec le produit.
 */
@Component({
  selector: 'app-product-identity-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    LocalizedTextFields,
    RouterLink,
  ],
  templateUrl: './product-identity-card.html',
  styleUrl: './product-identity-card.scss',
})
export class ProductIdentityCard {
  readonly product = input.required<FolieShopProductView>();
  readonly editable = input(false);
  readonly busy = input(false);
  /** `null` tant que l'arbre n'a pas été demandé. */
  readonly categories = input<readonly FoldSelectOption<string>[] | null>(null);

  readonly rename = output<FolieShopLocalizedInput>();
  readonly move = output<string>();
  readonly loadCategories = output();
  readonly setProductionReference = output<ProductionReference>();

  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly draftName = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly draftCategory = signal<string | null>(null);
  readonly draftReference = signal('');
  readonly draftWorkshop = signal('');

  protected readonly nameChanged = computed(
    () => !sameDraft(draftOf(this.product().name), this.draftName()),
  );
  protected readonly categoryChanged = computed(() => {
    const category = this.draftCategory();
    return category !== null && category !== this.product().categoryId;
  });
  protected readonly referenceChanged = computed(() => {
    const current = this.product().productionReference;
    const next = productionReferenceOf(this.draftReference(), this.draftWorkshop());
    return (
      (current?.reference ?? null) !== (next?.reference ?? null) ||
      (current?.workshop ?? null) !== (next?.workshop ?? null)
    );
  });

  constructor() {
    effect(() => {
      const product = this.product();
      this.draftName.set(draftOf(product.name));
      this.draftCategory.set(product.categoryId);
      this.draftReference.set(product.productionReference?.reference ?? '');
      this.draftWorkshop.set(product.productionReference?.workshop ?? '');
    });
  }

  submitName(): void {
    this.rename.emit(inputOf(this.draftName()));
  }

  submitCategory(): void {
    const category = this.draftCategory();
    if (category !== null && this.categoryChanged()) {
      this.move.emit(category);
    }
  }

  submitReference(): void {
    this.setProductionReference.emit(
      productionReferenceOf(this.draftReference(), this.draftWorkshop()),
    );
  }
}
