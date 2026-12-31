import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TILE_WIDTHS, sizedMedia } from '@lfd/front-ops/media-source';
import type { SetVariantMediaPayload } from '@lfd/pim-contracts';
import { FoldBadgeComponent, FoldButtonComponent, FoldPanelHostService } from 'fold-ng';

import { NotifyService } from '../../../../../notify.service';
import type { VariantOwnVisuals } from '../../../../data/models';
import {
  LibraryPicker,
  type LibraryPickerData,
  type PickedMedia,
} from '../../../library-picker/library-picker';
import { ProductHttpApi } from '../../../product-http-api';
import { ProductFormStore } from '../../product-form-store';

type VisualRole = 'hero' | 'thumbnail';

const ROLES: readonly {
  readonly role: VisualRole;
  readonly label: string;
  readonly phrase: string;
}[] = [
  { role: 'hero', label: 'Ouverture de fiche', phrase: "l'ouverture" },
  { role: 'thumbnail', label: 'Vignette de rayon', phrase: 'la vignette' },
];

const FOLLOWS: VariantOwnVisuals = { hero: null, thumbnail: null };

/**
 * **Les photos de la déclinaison ouverte** (`les-declinaisons.md`, « Les
 * photos ») : les siennes, ou celles de la fiche, usage par usage.
 *
 * Le geste principal pose la photo aux DEUX usages : une ouverture seule
 * laisserait l'ancienne vignette au rayon, et se lirait comme une panne.
 *
 * Écrit tout de suite, sur sa propre route, hors de « Tout enregistrer ». Un
 * refus remet l'état d'avant et dit le message du serveur.
 */
@Component({
  selector: 'app-variant-visuals-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldButtonComponent],
  templateUrl: './variant-visuals-form.html',
  styleUrl: './variant-visuals-form.scss',
})
export class VariantVisualsForm {
  private readonly products = inject(ProductHttpApi);
  private readonly notify = inject(NotifyService);
  private readonly store = inject(ProductFormStore);
  private readonly panels = inject(FoldPanelHostService);

  protected readonly busy = signal(false);

  private readonly variant = computed(() =>
    this.store.variants().find((entry) => entry.id === this.store.selectedVariantId()),
  );
  private readonly own = computed(() => this.variant()?.ownVisuals ?? FOLLOWS);

  /** Ce que la boutique montre pour chaque usage, et d'où ça vient. */
  protected readonly slots = computed(() =>
    ROLES.map((entry) => {
      const own = this.own()[entry.role];
      const url = own?.url ?? this.store.media().find((slot) => slot.role === entry.role)?.url;
      return {
        ...entry,
        own: own !== null,
        url: url === undefined ? null : sizedMedia(url, TILE_WIDTHS[1]),
      };
    }),
  );

  protected async choose(target: VisualRole | 'both'): Promise<void> {
    const variantId = this.variant()?.id;
    const picked = await this.panels.open<LibraryPickerData, readonly PickedMedia[]>(
      LibraryPicker,
      { data: { already: [], single: true } },
    ).closed;
    const url = picked?.[0]?.url;
    if (url === undefined || variantId === undefined) {
      return;
    }
    await this.save(
      variantId,
      target === 'both' ? { hero: { url }, thumbnail: { url } } : { [target]: { url } },
    );
  }

  protected async follow(role: VisualRole): Promise<void> {
    const variantId = this.variant()?.id;
    if (variantId !== undefined) {
      await this.save(variantId, { [role]: null });
    }
  }

  private async save(variantId: string, change: Partial<VariantOwnVisuals>): Promise<void> {
    const before =
      this.store.variants().find((entry) => entry.id === variantId)?.ownVisuals ?? FOLLOWS;
    const next: VariantOwnVisuals = { ...before, ...change };
    const payload: SetVariantMediaPayload = {
      hero: next.hero?.url ?? null,
      thumbnail: next.thumbnail?.url ?? null,
    };
    this.store.setVariantVisuals(variantId, next);
    this.busy.set(true);
    try {
      await this.products.setVariantMedia(this.store.productId(), variantId, payload);
      this.notify.success('Photos de la déclinaison enregistrées.');
    } catch (caught) {
      this.store.setVariantVisuals(variantId, before);
      this.notify.error(caught, "Les photos n'ont pas pu être enregistrées.");
    } finally {
      this.busy.set(false);
    }
  }
}
