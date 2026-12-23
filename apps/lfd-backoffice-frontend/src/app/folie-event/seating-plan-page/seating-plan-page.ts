import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  MoveSeatingGuestPayload,
  OpenSeatingPlanPayload,
  PlaceSeatingBookingsPayload,
  SeatingCelebrationView,
  SeatingPlanLookupView,
  SeatingRoomView,
  SeatingTableLayout,
} from '@lfd/backoffice-contracts';
import {
  celebrationsOf,
  FloorDesigner,
  type PartyDetachment,
  type PartyLock,
  SeatingBoard,
  type TableChange,
} from '@lfd/seating-ui';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldViewToggleComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { SeatingApi, sessionSubject } from '../data/seating-api';
import { SeatingPlanOpening } from '../seating-plan-opening/seating-plan-opening';
import {
  SeatingSettingsPanel,
  type SeatingSettingsPanelData,
} from '../seating-settings-panel/seating-settings-panel';

type LoadState = 'loading' | 'error' | 'ready';
type View = 'guests' | 'tables';

/**
 * **Le plan de table d'une séance** : l'ouvrir, placer les convives, arranger les
 * tables de ce soir-là. Un geste à la fois ; réussi ou refusé, le plan est relu
 * avant le suivant, parce que quelqu'un d'autre peut placer en même temps.
 */
@Component({
  selector: 'app-fe-seating-plan-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FloorDesigner,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    RouterLink,
    SeatingBoard,
    SeatingPlanOpening,
  ],
  templateUrl: './seating-plan-page.html',
  styleUrl: './seating-plan-page.scss',
})
export class SeatingPlanPage {
  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gesture = new Gesture();

  /** Le segment `:id` de la route : l'événement. */
  readonly id = input.required<string>();
  readonly sessionId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly lookup = signal<SeatingPlanLookupView | null>(null);
  protected readonly rooms = signal<readonly SeatingRoomView[]>([]);
  /** `null` : elles n'ont pas pu être lues, et l'écran le dit. */
  protected readonly celebrations = signal<readonly SeatingCelebrationView[] | null>([]);
  protected readonly view = signal<View>('guests');
  protected readonly viewOptions = [
    { value: 'guests', label: 'Placer les convives' },
    { value: 'tables', label: 'Arranger les tables' },
  ];
  /** Le geste ET la relecture qui le suit : le prochain part d'un plan à jour. */
  readonly busy = signal(false);
  /** Ce que le dernier geste a fait, lu à voix haute. */
  protected readonly outcome = signal('');

  protected readonly plan = computed(() => this.lookup()?.plan ?? null);
  protected readonly tables = computed(() =>
    (this.plan()?.tables ?? []).map((table) => ({ ...table, key: table.id })),
  );
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));
  protected readonly canReadEvent = computed(() =>
    this.permissions.can('folie_event_programme:read'),
  );
  private readonly subject = computed(() => sessionSubject(this.sessionId()));

  private readonly refusal = viewChild('refusal', { read: ElementRef<HTMLElement> });

  constructor() {
    // Le geste part souvent du bas de la page : son refus vient sous les yeux.
    effect(() => this.refusal()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => {
      this.sessionId();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const lookup = await this.api.plan(this.subject());
      this.celebrations.set(lookup.plan === null ? [] : await this.readCelebrations());
      this.rooms.set(await this.roomsFor(lookup));
      this.lookup.set(lookup);
      this.view.set(this.firstView(lookup));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** De la fiche, l'écran ne garde que les fêtes : les allergies ne restent pas ici. */
  private async readCelebrations(): Promise<readonly SeatingCelebrationView[] | null> {
    try {
      return celebrationsOf(await this.api.serviceSheet(this.subject()));
    } catch {
      return null;
    }
  }

  /** Les salles ne servent qu'à ouvrir un plan. */
  private async roomsFor({
    plan,
    place,
  }: SeatingPlanLookupView): Promise<readonly SeatingRoomView[]> {
    if (plan !== null || place === null || !this.canWrite()) {
      return [];
    }
    return (await this.api.rooms(place)).filter(({ archived }) => !archived);
  }

  /** Une salle encore vide commence par ses tables. */
  private firstView({ plan }: SeatingPlanLookupView): View {
    return plan !== null && plan.tables.length === 0 && this.canWrite() ? 'tables' : 'guests';
  }

  protected showView(value: string): void {
    this.view.set(value === 'tables' ? 'tables' : 'guests');
  }

  async open(payload: OpenSeatingPlanPayload): Promise<void> {
    await this.play('Le plan de table est ouvert.', () =>
      this.api.openPlan(this.subject(), payload),
    );
    const lookup = this.lookup();
    if (lookup !== null) {
      this.view.set(this.firstView(lookup));
    }
  }

  async settle(): Promise<void> {
    const plan = this.plan();
    if (plan === null) {
      return;
    }
    const { closed } = this.panels.open<SeatingSettingsPanelData, true>(SeatingSettingsPanel, {
      data: { plan, canWrite: this.canWrite() },
    });
    if ((await closed) === true) {
      await this.reread();
    }
  }

  place(payload: PlaceSeatingBookingsPayload): Promise<void> {
    return this.play('C’est placé.', () => this.api.place(this.subject(), payload));
  }

  moveGuest(payload: MoveSeatingGuestPayload): Promise<void> {
    return this.play('Convive déplacé.', () => this.api.moveGuest(this.subject(), payload));
  }

  release(bookingRefs: readonly string[]): Promise<void> {
    return this.play('Places libérées.', () => this.api.release(this.subject(), { bookingRefs }));
  }

  gather(bookingRefs: readonly string[]): Promise<void> {
    return this.play('Réservations réunies.', () =>
      this.api.gather(this.subject(), { bookingRefs }),
    );
  }

  lock({ partyId, locked }: PartyLock): Promise<void> {
    return this.play(locked ? 'Tablée verrouillée.' : 'Tablée déverrouillée.', () =>
      this.api.lock(this.subject(), partyId, { locked }),
    );
  }

  detach({ partyId, bookingRef }: PartyDetachment): Promise<void> {
    return this.play('Réservation détachée.', () =>
      this.api.detach(this.subject(), partyId, { bookingRef }),
    );
  }

  addTable(table: SeatingTableLayout): Promise<void> {
    return this.play(`Table ${table.number} ajoutée.`, () =>
      this.api.addTable(this.subject(), table),
    );
  }

  changeTable({ key, layout }: TableChange): Promise<void> {
    return this.play(`Table ${layout.number} enregistrée.`, () =>
      this.api.changeTable(this.subject(), key, layout),
    );
  }

  removeTable(id: string): Promise<void> {
    return this.play('Table retirée.', () => this.api.removeTable(this.subject(), id));
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.outcome.set('');
    try {
      const done = await this.gesture.run('Le geste n’a pas abouti : réessayez.', send);
      await this.reread();
      this.outcome.set(done ? success : '');
    } finally {
      this.busy.set(false);
    }
  }

  async reread(): Promise<void> {
    try {
      this.lookup.set(await this.api.plan(this.subject()));
    } catch (error) {
      this.notify.error(error, 'Le plan n’a pas pu être relu : rechargez la page.');
      // Un objet neuf : ce que l'écran avait déjà bougé revient à sa place.
      this.lookup.update((lookup) =>
        lookup?.plan ? { ...lookup, plan: { ...lookup.plan } } : lookup,
      );
    }
  }
}
