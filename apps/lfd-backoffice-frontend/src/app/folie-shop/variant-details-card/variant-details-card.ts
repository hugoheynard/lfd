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
  FolieShopParcel,
  FolieShopSupplierReference,
  FolieShopVariantView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { ProductsService } from '../data/products.service';
import { templateOf, type ParcelDraft } from '../category-template-card/category-template-card';
import { centsField } from '../../comptabilite/cents-field';
import { parcelLabel } from '../data/parcel-label';
import { priceCentsOf } from '../data/price-input';

const EMPTY_PARCEL: ParcelDraft = {
  lengthMm: null,
  widthMm: null,
  heightMm: null,
  weightGrams: null,
};

/** Le colis propre saisi, ou `null` s'il manque une dimension (on n'envoie rien). */
export function parcelOf(draft: ParcelDraft): FolieShopParcel | null {
  return templateOf({ axes: [], requiresComposition: false, parcel: draft })?.defaultParcel ?? null;
}

/** Une référence fournisseur saisie : les deux champs vides effacent (`null`). */
export function supplierReferenceOf(
  supplier: string,
  reference: string,
): FolieShopSupplierReference | null {
  const s = supplier.trim();
  const r = reference.trim();
  return s === '' && r === '' ? null : { supplier: s, reference: r };
}

/**
 * **Une déclinaison** (`plan-catalogue.md`, § 5.4, § 5.7) : son prix TTC,
 * son colis (le sien, ou celui de sa catégorie), son GTIN, sa référence
 * fournisseur ; la déclinaison par défaut ; arrêter, réactiver, et supprimer
 * depuis l'arrêt. Le domaine juge la clé du GTIN et les valeurs nulles, dans
 * ses mots.
 */
@Component({
  selector: 'app-variant-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: './variant-details-card.html',
  styleUrl: './variant-details-card.scss',
})
export class VariantDetailsCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly productId = input.required<string>();
  readonly variant = input.required<FolieShopVariantView>();
  /** « M · Noir » : le titre de la carte. */
  readonly label = input.required<string>();
  readonly isDefault = input(false);
  readonly editable = input(false);

  /** Un geste a été tenté — abouti ou refusé, le produit est à relire. */
  readonly changed = output();
  readonly closed = output();

  protected readonly busy = signal(false);
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly price = signal('');
  readonly ownParcel = signal(false);
  readonly parcel = signal<ParcelDraft>(EMPTY_PARCEL);
  readonly gtin = signal('');
  readonly supplier = signal('');
  readonly reference = signal('');

  protected readonly parcelSummary = computed(() => parcelLabel(this.variant()));
  protected readonly priceCents = computed(() => priceCentsOf(this.price()));
  protected readonly priceChanged = computed(
    () => this.priceCents() !== null && this.priceCents() !== this.variant().priceCents,
  );
  protected readonly parcelReady = computed(
    () => !this.ownParcel() || parcelOf(this.parcel()) !== null,
  );

  constructor() {
    effect(() => {
      const variant = this.variant();
      this.price.set(variant.priceCents === null ? '' : centsField(variant.priceCents));
      this.ownParcel.set(variant.parcel !== null);
      this.parcel.set(variant.parcel ?? EMPTY_PARCEL);
      this.gtin.set(variant.gtin ?? '');
      this.supplier.set(variant.supplierReference?.supplier ?? '');
      this.reference.set(variant.supplierReference?.reference ?? '');
    });
  }

  setParcelField(field: keyof ParcelDraft, value: number | null): void {
    this.parcel.update((draft) => ({ ...draft, [field]: value }));
  }

  async submitPrice(): Promise<void> {
    const priceCents = this.priceCents();
    if (priceCents !== null) {
      await this.run('Prix enregistré.', 'Le prix n’a pas pu être enregistré.', (p, v) =>
        this.api.changePrices(p, { variantIds: [v], priceCents }),
      );
    }
  }

  /** Sans colis propre, la déclinaison reprend celui de sa catégorie (`null`). */
  async submitPackage(): Promise<void> {
    const parcel = this.ownParcel() ? parcelOf(this.parcel()) : null;
    if (this.ownParcel() && parcel === null) {
      return;
    }
    await this.run('Colis enregistré.', 'Le colis n’a pas pu être enregistré.', (p, v) =>
      this.api.setPackage(p, v, parcel),
    );
  }

  async submitBarcode(): Promise<void> {
    const gtin = this.gtin().trim();
    await this.run('GTIN enregistré.', 'Le GTIN n’a pas pu être enregistré.', (p, v) =>
      this.api.setBarcode(p, v, gtin === '' ? null : gtin),
    );
  }

  async submitSupplierReference(): Promise<void> {
    const reference = supplierReferenceOf(this.supplier(), this.reference());
    await this.run('Référence enregistrée.', 'La référence n’a pas pu être enregistrée.', (p, v) =>
      this.api.setSupplierReference(p, v, reference),
    );
  }

  async makeDefault(): Promise<void> {
    await this.run(
      'Déclinaison par défaut choisie.',
      'Le choix n’a pas pu être enregistré.',
      (p, v) => this.api.setDefaultVariant(p, v),
    );
  }

  async discontinue(): Promise<void> {
    await this.run('Déclinaison arrêtée.', 'La déclinaison n’a pas pu être arrêtée.', (p, v) =>
      this.api.discontinue(p, v),
    );
  }

  async reactivate(): Promise<void> {
    await this.run('Déclinaison réactivée.', 'La déclinaison n’a pas pu être réactivée.', (p, v) =>
      this.api.reactivate(p, v),
    );
  }

  async remove(): Promise<void> {
    await this.run('Déclinaison supprimée.', 'La déclinaison n’a pas pu être supprimée.', (p, v) =>
      this.api.removeVariant(p, v),
    );
  }

  /** Un geste, puis `changed` : le produit se relit même après un refus, montré tel quel. */
  private async run(
    success: string,
    fallback: string,
    gesture: (productId: string, variantId: string) => Promise<void>,
  ): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await gesture(this.productId(), this.variant().id);
      this.notify.success(success);
    } catch (error) {
      this.notify.refused(error, fallback);
    } finally {
      this.busy.set(false);
      this.changed.emit();
    }
  }
}
