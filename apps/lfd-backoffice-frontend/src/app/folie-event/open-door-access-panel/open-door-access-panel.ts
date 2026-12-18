import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { FolieEventDoorAccessIssuedView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, shownOnce } from '../../shared/gesture-intents';
import { QrCode } from '../../shared/qr-code/qr-code';
import { DoorService } from '../data/door.service';
import { clockLabel } from '../data/door-labels';
import { Gesture } from '../data/gesture';

export interface OpenDoorAccessPanelData {
  readonly sessionId: string;
  /** La séance, en mots : le panneau la rappelle. */
  readonly sessionLabel: string;
}

/**
 * **Ouvrir l'accès d'un téléphone de porte** : un nom (« Porte B »), puis le
 * code d'ouverture, en QR et en texte. Il n'est montré qu'ici, une fois —
 * l'API n'en garde que l'empreinte, et un rejeu de la même intention est
 * refusé : fermer le panneau le perd. Ferme sur `true` dès qu'un accès existe.
 */
@Component({
  selector: 'app-fe-open-door-access-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    QrCode,
  ],
  templateUrl: './open-door-access-panel.html',
  styleUrl: './open-door-access-panel.scss',
})
export class OpenDoorAccessPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(DoorService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<OpenDoorAccessPanelData>();
  readonly label = signal('');
  /** Le code reçu : tant qu'il est là, le panneau ne montre que lui. */
  readonly issued = signal<FolieEventDoorAccessIssuedView | null>(null);

  readonly canSubmit = computed(
    () => this.label().trim() !== '' && this.issued() === null && !this.gesture.busy(),
  );
  protected readonly expiresAt = computed(() => {
    const issued = this.issued();
    return issued === null ? '' : clockLabel(issued.openingExpiresAt);
  });

  protected close(): void {
    this.ref.close(this.issued() === null ? undefined : true);
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { sessionId } = this.data();
    const label = this.label().trim();
    await this.gesture.run('L’accès n’a pas pu être ouvert.', async () => {
      this.issued.set(
        await shownOnce(this.intents, label, (key) => this.api.issue(sessionId, { label }, key)),
      );
    });
  }
}
