import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { SeatingSubjectRef, SeatingTableModelView } from '@lfd/backoffice-contracts';
import { type TableModelDescription, TableModelForm } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { Gesture } from '../data/gesture';
import { SeatingApi } from '../data/seating-api';

export interface SeatingTableModelPanelData {
  readonly place: SeatingSubjectRef;
  /** `null` : un modèle neuf. */
  readonly model: SeatingTableModelView | null;
  readonly canWrite: boolean;
}

/** **Un modèle de table** : le créer, le corriger, l'archiver. Ferme sur ce qui a été fait. */
@Component({
  selector: 'app-fe-seating-table-model-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    TableModelForm,
  ],
  templateUrl: './seating-table-model-panel.html',
  styleUrl: './seating-table-model-panel.scss',
})
export class SeatingTableModelPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeatingApi);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<SeatingTableModelPanelData>();

  protected readonly editable = computed(
    () => this.data().canWrite && this.data().model?.archived !== true,
  );
  protected readonly ready = signal(false);
  readonly canSubmit = computed(() => this.ready() && !this.gesture.busy());

  protected close(): void {
    this.ref.close();
  }

  async save(description: TableModelDescription): Promise<void> {
    const { place, model } = this.data();
    await this.play('Modèle enregistré.', async () => {
      if (model === null) {
        await this.api.addTableModel({ place, ...description });
      } else {
        await this.api.correctTableModel(model.id, { ...description, version: model.version });
      }
    });
  }

  async move(to: 'archive' | 'restore'): Promise<void> {
    const { model } = this.data();
    if (model !== null) {
      await this.play(to === 'archive' ? 'Modèle archivé.' : 'Modèle remis en service.', () =>
        this.api.moveTableModel(model.id, to, model.version),
      );
    }
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run('Le geste n’a pas abouti : réessayez.', send)) {
      this.ref.close(success);
    }
  }
}
