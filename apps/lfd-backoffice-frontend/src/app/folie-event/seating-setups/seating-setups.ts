import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieEventRecordStatus, SeatingSetupView } from '@lfd/backoffice-contracts';
import { openSeatCount } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { SeatingApi } from '../data/seating-api';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les mises en place d'un espace** : les ouvrir, en partir pour une autre, les archiver. */
@Component({
  selector: 'app-fe-seating-setups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    RouterLink,
  ],
  templateUrl: './seating-setups.html',
  styleUrl: './seating-setups.scss',
})
export class SeatingSetups {
  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly venueId = input.required<string>();
  readonly roomId = input.required<string>();
  /** On peut écrire, et l'espace est en service. */
  readonly editable = input(false);

  /** L'espace montre ses mises en place en service : il est à relire. */
  readonly changed = output();

  protected readonly tabs: readonly {
    readonly key: FolieEventRecordStatus;
    readonly label: string;
  }[] = [
    { key: 'active', label: 'En service' },
    { key: 'archived', label: 'Archivées' },
  ];
  protected readonly state = signal<LoadState>('loading');
  protected readonly tab = signal<FolieEventRecordStatus>('active');
  private readonly setups = signal<readonly SeatingSetupView[]>([]);
  protected readonly rows = computed(() =>
    this.setups().filter(({ archived }) => archived === (this.tab() === 'archived')),
  );
  protected readonly path = computed(() => [
    '/folie-event/lieux',
    this.venueId(),
    'salles',
    this.roomId(),
    'mises-en-place',
  ]);

  protected readonly rowKey = (row: SeatingSetupView): string => row.id;
  protected readonly columns = computed<readonly FoldTableColumn<SeatingSetupView>[]>(() => [
    { key: 'name', label: 'Nom' },
    { key: 'tables', label: 'Tables', numeric: true, value: (row) => row.tables.length },
    { key: 'seats', label: 'Places', numeric: true, value: (row) => openSeatCount(row.tables) },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions', align: 'right' as const }] : []),
  ]);

  constructor() {
    effect(() => {
      const id = this.roomId();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.roomId()): Promise<void> {
    this.state.set('loading');
    await this.read(id);
  }

  private async read(id = this.roomId()): Promise<void> {
    try {
      this.setups.set(await this.api.setups(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Réussi ou refusé, la liste est relue : quelqu'un d'autre a pu passer avant. */
  async move({ id, version }: SeatingSetupView, to: 'archive' | 'restore'): Promise<void> {
    if (this.gesture.busy()) {
      return;
    }
    const done = await this.gesture.run('Le geste n’a pas abouti : réessayez.', () =>
      this.api.moveSetup(id, to, version),
    );
    if (done) {
      this.notify.success(
        to === 'archive' ? 'Mise en place archivée.' : 'Mise en place remise en service.',
      );
    }
    await this.read();
    this.changed.emit();
  }
}
