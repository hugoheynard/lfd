import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type {
  FolieShopStockLocationKind,
  FolieShopStockLocationView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../../purchasing/data/gestures';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { TransfersService } from '../data/transfers.service';

export interface DraftTransferPanelData {
  /** Les emplacements en service, tous. */
  readonly locations: readonly FolieShopStockLocationView[];
}

/** Le transit se traverse, il ne se choisit pas. */
const ENDS: readonly FolieShopStockLocationKind[] = ['warehouse', 'shop', 'online', 'quarantine'];

/**
 * **Commencer un transfert** (`plan-stock.md`, § 5.7) : d'où, vers où, et
 * quand. Le trajet ne change plus ensuite. Ferme sur l'identifiant du
 * brouillon.
 */
@Component({
  selector: 'app-draft-transfer-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    StockPlacePicker,
  ],
  templateUrl: './draft-transfer-panel.html',
  styleUrl: './draft-transfer-panel.scss',
})
export class DraftTransferPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TransfersService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<DraftTransferPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly originId = signal<string | null>(null);
  readonly destinationId = signal<string | null>(null);
  readonly expectedArrivalOn = signal('');

  protected readonly ends = ENDS;
  /** Pourquoi ce trajet n'est pas un transfert ; `null` : il en est un, ou n'est pas fini. */
  readonly routeProblem = computed<string | null>(() => {
    const [origin, destination] = [
      this.location(this.originId()),
      this.location(this.destinationId()),
    ];
    if (origin === null || destination === null) {
      return null;
    }
    if (origin.id === destination.id) {
      return 'Le départ et l’arrivée sont le même emplacement. Pour changer d’adresse, passez par « Rangement ».';
    }
    const hosted =
      (destination.kind === 'online' && destination.hostedInId === origin.id) ||
      (origin.kind === 'online' && origin.hostedInId === destination.id);
    return hosted
      ? 'La boutique en ligne range ses pièces dans cet entrepôt : rien ne voyage. Passez par l’onglet « Web ».'
      : null;
  });
  readonly canSubmit = computed(
    () =>
      this.originId() !== null &&
      this.destinationId() !== null &&
      this.routeProblem() === null &&
      !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [originLocationId, destinationLocationId] = [this.originId(), this.destinationId()];
    if (originLocationId === null || destinationLocationId === null || !this.canSubmit()) {
      return;
    }
    const payload = {
      originLocationId,
      destinationLocationId,
      expectedArrivalOn: this.expectedArrivalOn() || null,
      lines: [],
    };
    await this.gesture.run('Le transfert n’a pas pu être créé.', async () => {
      // Un autre trajet est une autre intention : la même clé serait refusée.
      const { id } = await this.api.draft(payload, this.intents.keyFor(JSON.stringify(payload)));
      this.ref.close(id);
    });
  }

  private location(id: string | null): FolieShopStockLocationView | null {
    return this.data().locations.find((location) => location.id === id) ?? null;
  }
}
