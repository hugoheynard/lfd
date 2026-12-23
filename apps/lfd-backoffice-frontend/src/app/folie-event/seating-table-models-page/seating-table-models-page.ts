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
import type { FolieEventRecordStatus, SeatingTableModelView } from '@lfd/backoffice-contracts';
import { metresOf, spacePerGuestCm } from '@lfd/seating-ui';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { SeatingApi, venuePlace } from '../data/seating-api';
import {
  SeatingTableModelPanel,
  type SeatingTableModelPanelData,
} from '../seating-table-model-panel/seating-table-model-panel';

type LoadState = 'loading' | 'error' | 'ready';

const METRES = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** **La bibliothèque de tables d'un lieu** : le mobilier qu'on pose ensuite en un clic. */
@Component({
  selector: 'app-fe-seating-table-models-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './seating-table-models-page.html',
  styleUrl: './seating-table-models-page.scss',
})
export class SeatingTableModelsPage {
  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route : le lieu. */
  readonly id = input.required<string>();

  protected readonly tabs: readonly {
    readonly key: FolieEventRecordStatus;
    readonly label: string;
  }[] = [
    { key: 'active', label: 'En service' },
    { key: 'archived', label: 'Archivés' },
  ];
  protected readonly state = signal<LoadState>('loading');
  protected readonly tab = signal<FolieEventRecordStatus>('active');
  private readonly models = signal<readonly SeatingTableModelView[]>([]);
  protected readonly rows = computed(() =>
    this.models().filter(({ archived }) => archived === (this.tab() === 'archived')),
  );
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));
  protected readonly backTab = { onglet: 'espaces' };
  /** La page du lieu, ou ses seuls espaces pour qui ne tient pas le programme. */
  protected readonly back = computed(() => {
    const venue = ['/folie-event/lieux', this.id()];
    return this.permissions.can('folie_event_programme:read') ? venue : [...venue, 'salles'];
  });

  protected readonly rowKey = (row: SeatingTableModelView): string => row.id;
  protected readonly columns: readonly FoldTableColumn<SeatingTableModelView>[] = [
    { key: 'name', label: 'Nom', value: (row) => row.name },
    { key: 'size', label: 'Taille', value: sizeOf },
    { key: 'seats', label: 'Places', numeric: true, value: (row) => row.seats },
    {
      key: 'arrangement',
      label: 'Chaises',
      value: ({ arrangement }) => (arrangement === 'facing' ? 'Face à face' : 'Tout autour'),
    },
    { key: 'stock', label: 'Quantité', numeric: true, value: (row) => row.stock ?? '—' },
    { key: 'space', label: 'Par convive', value: (row) => `${spacePerGuestCm(row)} cm` },
  ];

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    try {
      this.models.set(await this.api.tableModels(venuePlace(id)));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** @param model `null` : un modèle neuf. */
  async open(model: SeatingTableModelView | null): Promise<void> {
    const { closed } = this.panels.open<SeatingTableModelPanelData, string>(
      SeatingTableModelPanel,
      { data: { place: venuePlace(this.id()), model, canWrite: this.canWrite() } },
    );
    const done = await closed;
    if (done !== undefined) {
      this.notify.success(done);
      await this.load();
    }
  }
}

function sizeOf({ shape, widthCm, lengthCm }: SeatingTableModelView): string {
  const width = METRES.format(metresOf(widthCm));
  return shape === 'round'
    ? `Ronde, ${width} m`
    : `${width} × ${METRES.format(metresOf(lengthCm))} m`;
}
