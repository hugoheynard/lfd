import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopCreatedView,
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldInputComponent,
  FoldListboxComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { StockLocationsService } from '../data/stock-locations.service';
import { StockPlacePicker } from '../stock-place-picker/stock-place-picker';

const KIND_OPTIONS: readonly FoldSelectOption<FolieShopStockLocationKind>[] = [
  { value: 'warehouse', label: 'Entrepôt' },
  { value: 'shop', label: 'Boutique' },
  { value: 'online', label: 'Boutique en ligne' },
  { value: 'quarantine', label: 'Quarantaine' },
  { value: 'transit', label: 'Transit' },
];

/** Ce que chaque sorte fait, dit au moment de choisir. */
const KIND_HINTS: Readonly<Record<FolieShopStockLocationKind, string>> = {
  warehouse: 'Reçoit les conteneurs et prépare les transferts.',
  shop: 'Reçoit des transferts et vend au comptoir.',
  online: 'Le stock que la boutique en ligne peut vendre. Ses pièces restent dans un entrepôt.',
  quarantine: 'Les pièces abîmées ou douteuses d’un entrepôt : elles ne se vendent pas.',
  transit: 'Ce qui voyage entre deux emplacements. Il n’y en a qu’un pour toute la société.',
};

const OPEN_SUBJECT = 'open-stock-location';

/**
 * **Ouvrir un emplacement** (`documentation/folie-shop/plan-stock.md`, § 5.1) :
 * sa sorte, son nom, et l'entrepôt qui l'héberge pour un en-ligne ou une
 * quarantaine. Le transit n'est proposé que s'il n'existe pas : il est unique.
 */
@Component({
  selector: 'app-open-location-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldInputComponent, FoldListboxComponent, StockPlacePicker],
  templateUrl: './open-location-form.html',
  styleUrl: './open-location-form.scss',
})
export class OpenLocationForm {
  private readonly api = inject(StockLocationsService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  /** Les emplacements en service : les hôtes possibles, et le transit déjà ouvert. */
  readonly locations = input.required<readonly FolieShopStockLocationView[]>();
  /** L'identifiant de l'emplacement ouvert. */
  readonly opened = output<string>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly kind = signal<FolieShopStockLocationKind>('warehouse');
  readonly name = signal('');
  readonly hostId = signal<string | null>(null);

  protected readonly sending = signal(false);
  protected readonly kindOptions = computed(() =>
    this.locations().some((location) => location.kind === 'transit')
      ? KIND_OPTIONS.filter((option) => option.value !== 'transit')
      : KIND_OPTIONS,
  );
  protected readonly hint = computed(() => KIND_HINTS[this.kind()]);
  protected readonly hosted = computed(
    () => this.kind() === 'online' || this.kind() === 'quarantine',
  );
  readonly canOpen = computed(
    () =>
      this.name().trim() !== '' && (!this.hosted() || this.hostId() !== null) && !this.sending(),
  );

  async open(): Promise<void> {
    if (!this.canOpen()) {
      return;
    }
    this.sending.set(true);
    try {
      const created = await this.send(this.kind(), this.name().trim());
      this.intents.done(OPEN_SUBJECT);
      this.name.set('');
      this.hostId.set(null);
      this.notify.success('Emplacement ouvert.');
      this.opened.emit(created.id);
    } catch (error) {
      this.notify.refused(error, 'L’emplacement n’a pas pu être ouvert.');
    } finally {
      this.sending.set(false);
    }
  }

  private send(kind: FolieShopStockLocationKind, name: string): Promise<FolieShopCreatedView> {
    const hostId = this.hostId() ?? '';
    switch (kind) {
      case 'warehouse':
      case 'shop':
        return this.api.openPhysical({ kind, name }, this.intents.keyFor(OPEN_SUBJECT));
      case 'quarantine':
        return this.api.openQuarantine({ name, hostId }, this.intents.keyFor(OPEN_SUBJECT));
      case 'online':
        return this.api.openOnline({ name, hostId });
      case 'transit':
        return this.api.openTransit({ name });
    }
  }
}
