import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  AddSeatingSpacePayload,
  MoveSeatingGuestPayload,
  OpenSeatingPlanPayload,
  PlaceSeatingBookingsPayload,
  SeatingPlanLookupView,
  SeatingRoomView,
  SeatingSubjectRef,
  SeatingTableLayout,
  SeatingTableModelView,
} from '@lfd/backoffice-contracts';
import {
  FloorDesigner,
  type PartyDetachment,
  type PartyLock,
  type RequestDecision,
  SeatingBoard,
  type SpaceLayout,
  type SpaceMove,
  spaceName,
  type TableChange,
  tablesIn,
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
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { Gesture } from '../data/gesture';
import { SeatingApi, sessionSubject } from '../data/seating-api';
import { SeatingPlanActions } from '../seating-plan-actions/seating-plan-actions';
import { SeatingPlanOpening } from '../seating-plan-opening/seating-plan-opening';
import { SeatingPlanSources } from '../seating-plan-sources/seating-plan-sources';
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
  // Pas de `RouterLink` : il se poserait AUSSI sur `fold-back-link`, qui a déjà le
  // sien. Un clic partirait deux fois, et la seconde sortie passerait la garde.
  imports: [
    FloorDesigner,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldViewToggleComponent,
    SeatingBoard,
    SeatingPlanActions,
    SeatingPlanOpening,
    SeatingPlanSources,
  ],
  templateUrl: './seating-plan-page.html',
  styleUrl: './seating-plan-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class SeatingPlanPage implements HasPendingChanges {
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
  /** La bibliothèque du lieu : ce qu'on pose en un clic. */
  protected readonly models = signal<readonly SeatingTableModelView[]>([]);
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
  /** Un report reprend son plan : un neuf condamnerait l'ancien, et le serveur le refuse. */
  protected readonly mustCarry = computed(
    () => this.lookup()?.sources.some(({ carriesGuests }) => carriesGuests) ?? false,
  );
  protected readonly tables = computed(() =>
    (this.plan()?.tables ?? []).map((table) => ({ ...table, key: table.id })),
  );
  protected readonly seated = computed(
    () =>
      new Set(
        (this.plan()?.tables ?? [])
          .filter(({ seatList }) => seatList.some(({ guestRef }) => guestRef !== null))
          .map(({ id }) => id),
      ),
  );
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));
  protected readonly canReadEvent = computed(() =>
    this.permissions.can('folie_event_programme:read'),
  );
  private readonly subject = computed(() => sessionSubject(this.sessionId()));

  private readonly designer = viewChild(FloorDesigner);
  private readonly unsaved = computed(() => this.designer()?.unsaved() ?? null);
  /** Une sortie a été retenue : la suivante passe, sauf si la saisie a changé depuis. */
  private readonly warned = linkedSignal({ source: this.unsaved, computation: () => false });
  protected readonly leaveWarned = computed(() => this.warned() && this.unsaved() !== null);

  private readonly toggle = viewChild(FoldViewToggleComponent);
  private readonly refusal = viewChild('refusal', { read: ElementRef<HTMLElement> });
  private readonly leaving = viewChild('leaving', { read: ElementRef<HTMLElement> });

  constructor() {
    // Le geste part souvent du bas de la page : son refus vient sous les yeux.
    effect(() => this.refusal()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => this.leaving()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => {
      this.sessionId();
      untracked(() => void this.load());
    });
  }

  /** La première sortie est retenue et dite ; la seconde passe. */
  canLeave(): boolean {
    if (this.unsaved() === null || this.warned()) {
      return true;
    }
    this.warned.set(true);
    return false;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.unsaved() !== null) {
      event.preventDefault();
    }
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const lookup = await this.api.plan(this.subject());
      this.rooms.set(await this.roomsFor(lookup));
      this.models.set(await this.modelsFor(lookup));
      this.lookup.set(lookup);
      this.view.set(this.firstView(lookup));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Ce qu'on ouvre, puis ce qu'on ajoute. Un plan déjà ouvert se montre même sans elles. */
  private async roomsFor({
    plan,
    place,
  }: SeatingPlanLookupView): Promise<readonly SeatingRoomView[]> {
    if (place === null || !this.canWrite()) {
      return [];
    }
    try {
      return (await this.api.rooms(place)).filter(({ archived }) => !archived);
    } catch (error) {
      if (plan === null) {
        throw error;
      }
      this.notify.error(error, 'Les autres espaces du lieu n’ont pas pu être lus.');
      return [];
    }
  }

  /** Une bibliothèque illisible n'empêche pas de poser une table ordinaire : on le dit. */
  private async modelsFor({
    place,
  }: SeatingPlanLookupView): Promise<readonly SeatingTableModelView[]> {
    if (place === null || !this.canWrite()) {
      return [];
    }
    try {
      return (await this.api.tableModels(place)).filter(({ archived }) => !archived);
    } catch (error) {
      this.notify.error(error, 'La bibliothèque de tables n’a pas pu être lue.');
      return [];
    }
  }

  /** Une salle encore vide commence par ses tables. */
  private firstView({ plan }: SeatingPlanLookupView): View {
    return plan !== null && plan.tables.length === 0 && this.canWrite() ? 'tables' : 'guests';
  }

  /** Changer de vue ferme les réglages d'une table : c'est aussi une sortie. */
  protected showView(value: string): void {
    const view = value === 'tables' ? 'tables' : 'guests';
    if (view === this.view()) {
      return;
    }
    if (this.canLeave()) {
      this.view.set(view);
    } else {
      // La bascule a déjà changé d'elle-même : elle revient à la vue affichée.
      this.toggle()?.value.set(this.view());
    }
  }

  open(payload: OpenSeatingPlanPayload): Promise<void> {
    return this.begin('Le plan de table est ouvert.', () =>
      this.api.openPlan(this.subject(), payload),
    );
  }

  carry(source: SeatingSubjectRef): Promise<void> {
    return this.begin('Le plan est repris.', () => this.api.carryPlan(this.subject(), { source }));
  }

  private async begin(success: string, send: () => Promise<void>): Promise<void> {
    await this.play(success, send);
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

  decide({ requestId, accepted }: RequestDecision): Promise<void> {
    return this.play(
      accepted ? 'Demande acceptée. Personne n’a changé de place.' : 'Demande refusée.',
      () => this.api.decideRequest(this.subject(), requestId, { accepted }),
    );
  }

  addSpace(payload: AddSeatingSpacePayload): Promise<void> {
    return this.play(this.spaceAdded(payload), () => this.api.addSpace(this.subject(), payload));
  }

  moveSpace({ number, to }: SpaceMove): Promise<void> {
    return this.play('Espace déplacé, avec ses tables.', () =>
      this.api.moveSpace(this.subject(), number, to),
    );
  }

  removeSpace(number: number): Promise<void> {
    return this.play('Espace retiré, avec ses tables.', () =>
      this.api.removeSpace(this.subject(), number),
    );
  }

  layOutSpace({ number, to }: SpaceLayout): Promise<void> {
    const plan = this.plan();
    const space = plan?.spaces.find((held) => held.number === number);
    if (plan === null || space === undefined) {
      return Promise.resolve();
    }
    const leaving = new Set(tablesIn(space, plan.spaces, plan.tables));
    const staying = plan.tables.filter((table) => !leaving.has(table));
    const done =
      to.setupId === null
        ? `${spaceName(space)} : plus aucune table.`
        : `${spaceName(space)} : mise en place changée.`;
    return this.play(done + this.renumbered(space.roomId, to.setupId, staying), () =>
      this.api.layOutSpace(this.subject(), number, to),
    );
  }

  private spaceAdded({ roomId, setupId }: AddSeatingSpacePayload): string {
    const room = this.rooms().find(({ id }) => id === roomId);
    const tables = this.plan()?.tables ?? [];
    return `${room?.name ?? 'L’espace'} : ajouté au plan.${this.renumbered(roomId, setupId, tables)}`;
  }

  /** Une table dont le numéro est pris en change : l'équipe le lit, elle l'a peut-être en tête. */
  private renumbered(
    roomId: string | null,
    setupId: string | null,
    held: readonly SeatingTableLayout[],
  ): string {
    const setups = this.rooms().find(({ id }) => id === roomId)?.setups ?? [];
    const coming = setups.find(({ id }) => id === setupId)?.tables ?? [];
    const taken = new Set(held.map(({ number }) => number));
    const renamed = coming.map(({ number }) => number).filter((one) => taken.has(one));
    if (renamed.length === 0) {
      return '';
    }
    return renamed.length === 1
      ? ` Le numéro ${renamed[0]} était déjà pris : sa table a reçu le suivant.`
      : ` Les numéros ${renamed.join(', ')} étaient déjà pris : ces tables ont reçu les suivants.`;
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
