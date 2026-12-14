import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { VariantMinQuantities, VariantOrderMultiples } from '@lfd/pim-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldFieldsetComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../../../../notify.service';
import { ProductHttpApi } from '../../../product-http-api';
import { ProductFormStore } from '../../product-form-store';

/** Une clientèle : un champ de la carte. */
type MinQuantityAudience = keyof VariantMinQuantities;

/** Un minimum (ou un multiple) de 1 ne dit rien : la plus petite valeur qui contraint. */
const SMALLEST_MINIMUM = 2;

/** Aucun minimum, pour personne : ce que montre une déclinaison absente. */
const NO_MINIMUMS: VariantMinQuantities = { pro: null, public: null };

/** Aucun multiple : ce que montre aussi un serveur d'avant le multiple. */
const NO_MULTIPLES: VariantOrderMultiples = { pro: null, public: null };

/**
 * Les deux champs, par audience seulement (Hugo, 2026-10-29) : le catalogue
 * ne sait pas distinguer d'office à emporter et sur place.
 */
const FIELDS: readonly { readonly key: MinQuantityAudience; readonly label: string }[] = [
  { key: 'public', label: 'Particuliers' },
  { key: 'pro', label: 'Professionnels' },
];

/**
 * **La quantité minimale d'une déclinaison** (`plan-quantite-minimale.md`, M3) :
 * un minimum pour les particuliers, un pour les professionnels, en pièces, pour
 * la déclinaison ouverte dans la barre — et à côté, le multiple de commande
 * (« par 12 », `plan-multiple-de-commande.md`), écrit dans le même geste et
 * sous la même case « suit le défaut ».
 *
 * Elle écrit sur sa propre route, hors de « Tout enregistrer », comme
 * l'audience : un refus remet les champs dans l'état chargé, parce qu'une
 * carte qui affiche ce que le serveur a refusé mentirait sur ce qui se vend.
 */
@Component({
  selector: 'app-min-quantities-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldFieldsetComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './min-quantities-form.html',
  styleUrl: './min-quantities-form.scss',
})
export class MinQuantitiesForm {
  private readonly products = inject(ProductHttpApi);
  private readonly notify = inject(NotifyService);
  private readonly store = inject(ProductFormStore);

  protected readonly fields = FIELDS;
  protected readonly busy = signal(false);

  protected readonly variant = computed(() => {
    const id = this.store.selectedVariantId();
    return this.store.variants().find((candidate) => candidate.id === id) ?? null;
  });

  protected readonly soldByWeight = computed(() => this.variant()?.saleUnit === 'weight');
  protected readonly isDefault = computed(() => this.variant()?.isDefault ?? true);

  /** L'état chargé : la référence du « modifié ? ». */
  private readonly loaded = computed<VariantMinQuantities>(
    () => this.variant()?.minQuantities ?? NO_MINIMUMS,
  );
  private readonly loadedMultiples = computed<VariantOrderMultiples>(
    () => this.variant()?.orderMultiples ?? NO_MULTIPLES,
  );
  private readonly loadedFollows = computed(
    () => this.variant()?.minQuantityFollowsDefault ?? false,
  );

  protected readonly draft = linkedSignal<VariantMinQuantities>(() => this.loaded());
  protected readonly multiplesDraft = linkedSignal<VariantOrderMultiples>(() =>
    this.loadedMultiples(),
  );
  protected readonly follows = linkedSignal<boolean>(() => this.loadedFollows());

  /** Un champ saisi sous 2 ou hors entier — le refus local. */
  protected readonly invalid = computed(
    () =>
      !this.follows() &&
      FIELDS.some(
        ({ key }) => isOffRange(this.draft()[key]) || isOffRange(this.multiplesDraft()[key]),
      ),
  );

  /**
   * Un minimum qui n'est pas un multiple du multiple (12 et 15) : le
   * référentiel le refuserait (`plan-multiple-de-commande.md`, Q3).
   */
  protected readonly offMultiple = computed(
    () =>
      !this.follows() &&
      !this.invalid() &&
      FIELDS.some(({ key }) => {
        const minimum = this.draft()[key];
        const multiple = this.multiplesDraft()[key];
        return minimum !== null && multiple !== null && minimum % multiple !== 0;
      }),
  );

  protected readonly dirty = computed(
    () =>
      this.follows() !== this.loadedFollows() ||
      (!this.follows() &&
        (!samePair(this.draft(), this.loaded()) ||
          !samePair(this.multiplesDraft(), this.loadedMultiples()))),
  );

  protected readonly canSave = computed(
    () => this.dirty() && !this.invalid() && !this.offMultiple() && !this.busy(),
  );

  /** Cochée, la carte montre les minimums du défaut — ce qui s'appliquera vraiment. */
  private readonly defaultMinimums = computed(
    () =>
      this.store.variants().find((candidate) => candidate.isDefault)?.minQuantities ?? NO_MINIMUMS,
  );

  private readonly defaultMultiples = computed(
    () =>
      this.store.variants().find((candidate) => candidate.isDefault)?.orderMultiples ??
      NO_MULTIPLES,
  );

  protected valueOf(audience: MinQuantityAudience): number | null {
    return (this.follows() ? this.defaultMinimums() : this.draft())[audience];
  }

  protected setValue(audience: MinQuantityAudience, value: number | null): void {
    this.draft.update((draft) => ({ ...draft, [audience]: value }));
  }

  protected multipleOf(audience: MinQuantityAudience): number | null {
    return (this.follows() ? this.defaultMultiples() : this.multiplesDraft())[audience];
  }

  protected setMultiple(audience: MinQuantityAudience, value: number | null): void {
    this.multiplesDraft.update((draft) => ({ ...draft, [audience]: value }));
  }

  protected async save(): Promise<void> {
    const variant = this.variant();
    if (variant === null || !this.canSave()) {
      return;
    }
    this.busy.set(true);
    try {
      await this.products.setVariantMinQuantities(
        this.store.productId(),
        variant.id,
        this.follows() ? 'follow' : this.draft(),
        this.follows() ? undefined : this.multiplesDraft(),
      );
      this.notify.success(
        this.follows()
          ? 'La déclinaison suit le minimum de la déclinaison par défaut.'
          : 'Quantité minimale enregistrée.',
      );
      await this.store.reloadVariants();
    } catch (caught) {
      this.draft.set(this.loaded());
      this.multiplesDraft.set(this.loadedMultiples());
      this.follows.set(this.loadedFollows());
      this.notify.error(caught, "La quantité minimale n'a pas pu être enregistrée.");
    } finally {
      this.busy.set(false);
    }
  }
}

function samePair(left: VariantMinQuantities, right: VariantMinQuantities): boolean {
  return left.pro === right.pro && left.public === right.public;
}

function isOffRange(value: number | null): boolean {
  return value !== null && (!Number.isInteger(value) || value < SMALLEST_MINIMUM);
}
