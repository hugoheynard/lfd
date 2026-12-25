import { Component, computed, inject, signal } from '@angular/core';
import type { CommerceOperationView, GiftOfferView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { CommerceOperationsService } from '../../operations/commerce-operations.service';
import { GiftOfferCard } from '../gift-offer-card/gift-offer-card';
import {
  GiftOfferDialog,
  type GiftOfferDialogData,
  type GiftOfferDialogResult,
} from '../gift-offer-dialog/gift-offer-dialog';
import { operationName } from '../gift-offer-words';
import { GiftOffersService } from '../gift-offers.service';

type LoadState = 'loading' | 'error' | 'ready';

const DONE: Readonly<Record<GiftOfferDialogResult, string>> = {
  created: 'Offre créée.',
  edited: 'Offre enregistrée.',
  archived: 'Offre archivée.',
};

/**
 * **Cadeaux de commande** — les offres, où chacune en est, et les gestes qui
 * les tiennent (`documentation/promotions/plan-cadeaux-de-commande.md`).
 *
 * L'API ne sert que la clé de l'opération : son nom vient de l'écran
 * Opérations, sous son droit (`lfc_operations:read`). Sans lui, la clé reste.
 */
@Component({
  selector: 'app-gift-offers-page',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    GiftOfferCard,
  ],
  templateUrl: './gift-offers-page.html',
  styleUrl: './gift-offers-page.scss',
})
export class GiftOffersPage {
  private readonly api = inject(GiftOffersService);
  private readonly operationsApi = inject(CommerceOperationsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);

  protected readonly state = signal<LoadState>('loading');
  private readonly offers = signal<readonly GiftOfferView[]>([]);
  protected readonly operations = signal<readonly CommerceOperationView[] | null>(null);
  protected readonly live = computed(() => this.offers().filter((o) => o.archivedAt === null));
  protected readonly archived = computed(() => this.offers().filter((o) => o.archivedAt !== null));
  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_gifts:write'));

  /** L'offre dont une suspension ou une reprise est en vol. */
  protected readonly busy = signal<string | null>(null);
  protected readonly refusals = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly operationOf = (offer: GiftOfferView): string =>
    operationName(offer.operationKey, this.operations());

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [offers, operations] = await Promise.all([this.api.list(), this.readOperations()]);
      this.offers.set(offers);
      this.operations.set(operations);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async open(offer: GiftOfferView | null): Promise<void> {
    const data: GiftOfferDialogData = { offer, operations: this.operations() };
    const result = await this.panels.open<GiftOfferDialogData, GiftOfferDialogResult>(
      GiftOfferDialog,
      { data },
    ).closed;
    if (result !== undefined) {
      if (offer !== null) {
        this.refuse(offer.id, null);
      }
      await this.saved(DONE[result]);
    }
  }

  protected pause(offer: GiftOfferView): Promise<void> {
    return this.run(
      offer.id,
      'Offre mise en pause.',
      "L'offre n'a pas pu être mise en pause.",
      () => this.api.pause(offer.id),
    );
  }

  protected resume(offer: GiftOfferView): Promise<void> {
    return this.run(offer.id, 'Offre reprise.', "L'offre n'a pas pu être reprise.", () =>
      this.api.resume(offer.id),
    );
  }

  private async run(
    id: string,
    success: string,
    fallback: string,
    write: () => Promise<void>,
  ): Promise<void> {
    if (this.busy() !== null) {
      return;
    }
    this.busy.set(id);
    this.refuse(id, null);
    try {
      await write();
      await this.saved(success);
    } catch (error) {
      this.refuse(id, httpErrorMessage(error, fallback));
    } finally {
      this.busy.set(null);
    }
  }

  /** On annonce, puis on relit : l'état et les comptes sont ceux du serveur. */
  private async saved(message: string): Promise<void> {
    this.notify.success(message);
    try {
      this.offers.set(await this.api.list());
    } catch (error) {
      this.notify.error(error, "Les offres n'ont pas pu être relues. Rechargez la page.");
    }
  }

  private refuse(id: string, message: string | null): void {
    this.refusals.update((all) => {
      const next = new Map(all);
      if (message === null) {
        next.delete(id);
      } else {
        next.set(id, message);
      }
      return next;
    });
  }

  /** Au mieux : une panne ici ne cache pas les offres. */
  private async readOperations(): Promise<readonly CommerceOperationView[] | null> {
    if (!this.permissions.can('lfc_operations:read')) {
      return null;
    }
    try {
      return await this.operationsApi.list();
    } catch {
      return null;
    }
  }
}
