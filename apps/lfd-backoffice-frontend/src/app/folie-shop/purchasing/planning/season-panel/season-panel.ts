import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopSeasonDetails } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldFieldsetComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { PanelGesture } from '../../data/gestures';
import { SeasonsService } from '../data/seasons.service';

export interface SeasonPanelData {
  /** `null` : une nouvelle saison. */
  readonly season: (FolieShopSeasonDetails & { readonly id: string }) | null;
}

/**
 * **Créer une saison, ou corriger son code et ses dates** (`plan-stock.md`,
 * § 10.3 bis). L'ordre des dates se juge au serveur, qui le refuse dans ses
 * mots. Ferme sur l'identifiant de la saison.
 */
@Component({
  selector: 'app-season-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldFieldsetComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './season-panel.html',
  styleUrl: './season-panel.scss',
})
export class SeasonPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeasonsService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<SeasonPanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly code = linkedSignal(() => this.data().season?.code ?? '');
  readonly buyingFrom = linkedSignal(() => this.data().season?.buyingFrom ?? '');
  readonly buyingTo = linkedSignal(() => this.data().season?.buyingTo ?? '');
  readonly salesFrom = linkedSignal(() => this.data().season?.salesFrom ?? '');
  readonly salesTo = linkedSignal(() => this.data().season?.salesTo ?? '');

  private readonly details = computed<FolieShopSeasonDetails>(() => ({
    code: this.code().trim().toUpperCase(),
    buyingFrom: this.buyingFrom(),
    buyingTo: this.buyingTo(),
    salesFrom: this.salesFrom(),
    salesTo: this.salesTo(),
  }));
  readonly canSubmit = computed(
    () => Object.values(this.details()).every((value) => value !== '') && !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const details = this.details();
    const season = this.data().season;
    await this.gesture.run('La saison n’a pas pu être enregistrée.', async () => {
      if (season !== null) {
        await this.api.change(season.id, details);
        this.ref.close(season.id);
        return;
      }
      const { id } = await sentOnce(this.intents, JSON.stringify(details), (key) =>
        this.api.declare(details, key),
      );
      this.ref.close(id);
    });
  }
}
