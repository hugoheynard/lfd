import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieEventRecordStatus, SeatingRoomView } from '@lfd/backoffice-contracts';
import { metresOf } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { SeatingApi, venuePlace } from '../data/seating-api';

type LoadState = 'loading' | 'error' | 'ready';

const METRES = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** **Les espaces d'un lieu**, prêts à servir pour une soirée. Un clic ouvre le dessin. */
@Component({
  selector: 'app-fe-venue-spaces',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldElementTitleComponent,
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    RouterLink,
  ],
  templateUrl: './venue-spaces.html',
  styleUrl: './venue-spaces.scss',
})
export class VenueSpaces {
  private readonly api = inject(SeatingApi);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  /** Le lieu. */
  readonly venueId = input.required<string>();

  protected readonly tabs: readonly {
    readonly key: FolieEventRecordStatus;
    readonly label: string;
  }[] = [
    { key: 'active', label: 'En service' },
    { key: 'archived', label: 'Archivés' },
  ];
  protected readonly state = signal<LoadState>('loading');
  protected readonly tab = signal<FolieEventRecordStatus>('active');
  private readonly rooms = signal<readonly SeatingRoomView[]>([]);
  protected readonly rows = computed(() =>
    this.rooms().filter(({ archived }) => archived === (this.tab() === 'archived')),
  );
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));

  protected readonly rowKey = (row: SeatingRoomView): string => row.id;
  protected readonly columns: readonly FoldTableColumn<SeatingRoomView>[] = [
    { key: 'name', label: 'Nom', value: (row) => row.name },
    {
      key: 'size',
      label: 'Taille',
      value: ({ widthCm, lengthCm }) =>
        `${METRES.format(metresOf(widthCm))} × ${METRES.format(metresOf(lengthCm))} m`,
    },
    {
      key: 'maxAttendance',
      label: 'Jauge',
      numeric: true,
      value: (row) => row.maxAttendance ?? 'À saisir',
    },
    { key: 'tables', label: 'Tables', numeric: true, value: (row) => row.tables.length },
    {
      key: 'seats',
      label: 'Places',
      numeric: true,
      value: (row) => row.tables.reduce((sum, { seats }) => sum + seats, 0),
    },
  ];

  constructor() {
    effect(() => {
      const id = this.venueId();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.venueId()): Promise<void> {
    this.state.set('loading');
    try {
      this.rooms.set(await this.api.rooms(venuePlace(id)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async open(room: SeatingRoomView): Promise<void> {
    await this.router.navigate(['/folie-event/lieux', this.venueId(), 'salles', room.id]);
  }
}
