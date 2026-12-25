import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
} from '@angular/core';
import { disabled, form, FormField } from '@angular/forms/signals';
import type {
  CatalogAdminItemView,
  CommerceOperationView,
  GiftOfferView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldDangerZoneComponent,
  FoldDateComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  type FoldPanelDefaults,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CatalogueService } from '../../b2b/catalogue/catalogue.service';
import type { CatalogProduct } from '../../contenu/storefront-catalog';
import { StorefrontProductPicker } from '../../contenu/storefront-product-picker/storefront-product-picker';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import {
  EMPTY_GIFT_OFFER,
  giftOfferDraftOf,
  type GiftOfferDraft,
  readGiftOffer,
  sameGiftOffer,
} from '../gift-offer-draft';
import {
  AUDIENCE_OPTIONS,
  frozenReason,
  operationOptions,
  RULE_OPTIONS,
} from '../gift-offer-words';
import { GiftOffersService } from '../gift-offers.service';

export interface GiftOfferDialogData {
  /** L'offre à modifier ; `null` pour en créer une. */
  readonly offer: GiftOfferView | null;
  /** Les opérations, telles que la page les a lues ; `null` si elles ne se lisent pas. */
  readonly operations: readonly CommerceOperationView[] | null;
}

/** Ce qui a abouti ; renoncer ne rend rien. */
export type GiftOfferDialogResult = 'created' | 'edited' | 'archived';

type CatalogueState = 'loading' | 'ready' | 'error' | 'forbidden';

const CREATE = 'create';

/**
 * **Créer ou modifier une offre cadeau** — et l'archiver.
 *
 * L'article et la règle se figent dès qu'une commande porte l'offre. Un refus
 * du serveur reste dans le dialogue, tel qu'il est écrit.
 */
@Component({
  selector: 'app-gift-offer-dialog',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldDangerZoneComponent,
    FoldDateComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
    FormField,
    StorefrontProductPicker,
  ],
  templateUrl: './gift-offer-dialog.html',
  styleUrl: './gift-offer-dialog.scss',
})
export class GiftOfferDialog implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'lg', surface: 'solid' };

  private readonly ref = inject<FoldPanelRef<GiftOfferDialogResult>>(FoldPanelRef);
  private readonly api = inject(GiftOffersService);
  private readonly catalogueApi = inject(CatalogueService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  readonly data = input.required<GiftOfferDialogData>();

  protected readonly offer = computed(() => this.data().offer);
  protected readonly frozen = computed(() => {
    const offer = this.offer();
    return offer === null ? null : frozenReason(offer.tally);
  });

  private readonly initial = computed<GiftOfferDraft>(() => {
    const offer = this.offer();
    return offer === null ? EMPTY_GIFT_OFFER : giftOfferDraftOf(offer);
  });
  protected readonly draft = linkedSignal<GiftOfferDraft>(() => this.initial());
  protected readonly fields = form(this.draft, (path) => {
    disabled(path.rule, { when: () => this.frozen() !== null });
    disabled(path.operationKey, { when: () => this.data().operations === null });
  });

  protected readonly rules = RULE_OPTIONS;
  protected readonly audiences = AUDIENCE_OPTIONS;
  protected readonly operations = computed(() =>
    operationOptions(this.data().operations, this.offer()?.operationKey ?? null),
  );

  protected readonly catalogue = signal<CatalogueState>('loading');
  protected readonly products = signal<readonly CatalogProduct[]>([]);
  /** L'article d'aujourd'hui, pour le champ grisé. */
  protected readonly itemLabel = computed(() => {
    const offer = this.offer();
    return offer === null ? '' : `${offer.itemName ?? 'Absent du catalogue'} · ${offer.itemSku}`;
  });

  protected readonly saving = signal(false);
  protected readonly archiving = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly archiveRefusal = signal<string | null>(null);

  private readonly reading = computed(() => readGiftOffer(this.draft(), this.offer()));
  /** Ce qui manque encore : le bouton fermé dit pourquoi. */
  protected readonly missing = computed(() => {
    const reading = this.reading();
    return reading.ok ? null : reading.problem;
  });
  protected readonly canSave = computed(
    () => this.reading().ok && !this.archiving() && !sameGiftOffer(this.draft(), this.initial()),
  );

  ngOnInit(): void {
    if (this.frozen() === null) {
      void this.loadCatalogue();
    }
  }

  protected pick(itemSku: string): void {
    this.draft.update((draft) => ({ ...draft, itemSku }));
  }

  protected async loadCatalogue(): Promise<void> {
    if (!this.permissions.can('lfc_catalog:read')) {
      this.catalogue.set('forbidden');
      return;
    }
    this.catalogue.set('loading');
    try {
      this.products.set(productsOf(await this.catalogueApi.list()));
      this.catalogue.set('ready');
    } catch {
      this.catalogue.set('error');
    }
  }

  protected async submit(): Promise<void> {
    const reading = this.reading();
    if (!reading.ok || !this.canSave() || this.saving()) {
      return;
    }
    const { payload } = reading;
    const offer = this.offer();
    this.saving.set(true);
    this.refusal.set(null);
    try {
      if (offer === null) {
        await sentOnce(this.intents, CREATE, (key) => this.api.create(payload, key));
      } else {
        await this.api.edit(offer.id, payload);
      }
      this.ref.close(offer === null ? 'created' : 'edited');
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "L'offre n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected async archive(): Promise<void> {
    const offer = this.offer();
    if (offer === null || this.archiving() || this.saving()) {
      return;
    }
    this.archiving.set(true);
    this.archiveRefusal.set(null);
    try {
      await this.api.archive(offer.id);
      this.ref.close('archived');
    } catch (error) {
      this.archiveRefusal.set(httpErrorMessage(error, "L'offre n'a pas pu être archivée."));
    } finally {
      this.archiving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}

/** Tout le catalogue publié : l'article offert peut être vendu, ou masqué à une clientèle. */
function productsOf(
  items: readonly Pick<CatalogAdminItemView, 'sku' | 'name' | 'categoryId'>[],
): readonly CatalogProduct[] {
  return items.map((item) => ({ sku: item.sku, name: item.name, shelf: item.categoryId }));
}
