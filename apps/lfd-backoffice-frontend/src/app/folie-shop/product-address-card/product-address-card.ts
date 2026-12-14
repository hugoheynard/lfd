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
  FolieShopProductView,
  SetFolieShopProductSeoPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import {
  draftOf,
  EMPTY_LOCALIZED_DRAFT,
  inputOf,
  isEmptyDraft,
  sameDraft,
  type LocalizedDraft,
} from '../data/localized-draft';
import { playProductGesture } from '../data/product-gesture';
import { ProductsService } from '../data/products.service';
import { LocalizedTextFields } from '../localized-text-fields/localized-text-fields';

/** Les textes pour les moteurs saisis → l'API : vidé dans les trois langues, un texte s'efface. */
export function seoPayloadOf(
  title: LocalizedDraft,
  description: LocalizedDraft,
): SetFolieShopProductSeoPayload {
  return {
    title: isEmptyDraft(title) ? null : inputOf(title),
    description: isEmptyDraft(description) ? null : inputOf(description),
  };
}

/**
 * **L'adresse d'un produit et son référencement** (`plan-catalogue.md`,
 * § 5.9) : la fin de l'adresse de sa page, ses anciennes adresses (qui
 * redirigent, et ne seront jamais reprises), et le titre et la description
 * pour les moteurs dans les trois langues — sans eux, la boutique prend le
 * nom et le début de la description. Joue ses gestes elle-même.
 */
@Component({
  selector: 'app-product-address-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    LocalizedTextFields,
  ],
  templateUrl: './product-address-card.html',
  styleUrl: './product-address-card.scss',
})
export class ProductAddressCard {
  private readonly api = inject(ProductsService);
  private readonly notify = inject(NotifyService);

  readonly product = input.required<FolieShopProductView>();
  readonly editable = input(false);

  readonly changed = output();

  protected readonly busy = signal(false);
  /** Les saisies — publiques pour que la spec joue les gestes sans le DOM de fold. */
  readonly slug = signal('');
  readonly seoTitle = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);
  readonly seoDescription = signal<LocalizedDraft>(EMPTY_LOCALIZED_DRAFT);

  protected readonly slugChanged = computed(() => {
    const slug = this.slug().trim();
    return slug !== '' && slug !== this.product().slug;
  });
  protected readonly seoChanged = computed(() => {
    const seo = this.product().seo;
    return (
      !sameDraft(draftOf(seo.title), this.seoTitle()) ||
      !sameDraft(draftOf(seo.description), this.seoDescription())
    );
  });

  constructor() {
    effect(() => {
      const product = this.product();
      this.slug.set(product.slug ?? '');
      this.seoTitle.set(draftOf(product.seo.title));
      this.seoDescription.set(draftOf(product.seo.description));
    });
  }

  async changeSlug(): Promise<void> {
    const slug = this.slug().trim();
    if (!this.slugChanged()) {
      return;
    }
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Adresse enregistrée.',
      fallback: 'L’adresse n’a pas pu être enregistrée.',
      gesture: () => this.api.changeSlug(this.product().id, slug),
      done: () => this.changed.emit(),
    });
  }

  async setSeo(): Promise<void> {
    const payload = seoPayloadOf(this.seoTitle(), this.seoDescription());
    await playProductGesture({
      busy: this.busy,
      notify: this.notify,
      success: 'Référencement enregistré.',
      fallback: 'Le référencement n’a pas pu être enregistré.',
      gesture: () => this.api.setSeo(this.product().id, payload),
      done: () => this.changed.emit(),
    });
  }
}
