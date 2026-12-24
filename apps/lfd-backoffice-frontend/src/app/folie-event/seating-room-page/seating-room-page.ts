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
import { Router } from '@angular/router';
import type { SeatingRoomView } from '@lfd/backoffice-contracts';
import { type RoomDrawing, RoomEditor } from '@lfd/seating-ui';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDangerZoneComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { Gesture } from '../data/gesture';
import { SeatingApi, venuePlace } from '../data/seating-api';
import { SeatingSetups } from '../seating-setups/seating-setups';

type LoadState = 'loading' | 'error' | 'ready';
type RoomTab = 'structure' | 'mises-en-place';

/**
 * **Un espace** : sa structure, qu'on dessine et qu'on archive, et ses mises en place.
 * L'onglet est dans l'adresse, et en changer ne perd pas un dessin en cours. Après chaque
 * geste, réussi ou refusé, l'espace est relu ; un dessin refusé reste à l'écran tant que
 * personne d'autre ne l'a changé.
 */
@Component({
  selector: 'app-fe-seating-room-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Pas de `RouterLink` : il se poserait AUSSI sur `fold-back-link`, qui a déjà le
  // sien. Un clic partirait deux fois, et la seconde sortie passerait la garde.
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDangerZoneComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabsComponent,
    RoomEditor,
    SeatingSetups,
  ],
  templateUrl: './seating-room-page.html',
  styleUrl: './seating-room-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class SeatingRoomPage implements HasPendingChanges {
  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  protected readonly gesture = new Gesture();

  /** Le segment `:id` de la route : le lieu. */
  readonly id = input.required<string>();
  /** Le segment `:roomId` ; absent : une salle neuve. */
  readonly roomId = input<string>();
  /** `?onglet=mises-en-place` ; absent : la structure. */
  readonly onglet = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly room = signal<SeatingRoomView | null>(null);
  protected readonly rereading = signal(false);
  protected readonly busy = computed(() => this.gesture.busy() || this.rereading());
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));
  protected readonly backTab = { onglet: 'espaces' };
  /** La page du lieu, ou ses seuls espaces pour qui ne tient pas le programme. */
  protected readonly back = computed(() => {
    const venue = ['/folie-event/lieux', this.id()];
    return this.permissions.can('folie_event_programme:read') ? venue : [...venue, 'salles'];
  });
  protected readonly archived = computed(() => this.room()?.archived ?? false);
  protected readonly tabs: readonly { readonly key: RoomTab; readonly label: string }[] = [
    { key: 'structure', label: 'La structure' },
    { key: 'mises-en-place', label: 'Mises en place' },
  ];
  /** Un espace neuf n'a que sa structure : une mise en place se pose dans un espace qui existe. */
  protected readonly tab = computed<RoomTab>(() =>
    this.room() !== null && this.onglet() === 'mises-en-place' ? 'mises-en-place' : 'structure',
  );
  protected readonly editable = computed(() => this.canWrite() && !this.archived());

  private readonly editor = viewChild(RoomEditor);
  /** Une salle neuve vient d'être créée : on part vers son adresse, rien ne se perd. */
  private readonly created = signal(false);
  private readonly unsaved = computed(
    () => this.editable() && !this.created() && (this.editor()?.dirty() ?? false),
  );
  /** Une sortie a été retenue : la suivante passe, sauf si le dessin a changé depuis. */
  private readonly warned = linkedSignal({
    source: () => this.editor()?.draft(),
    computation: () => false,
  });
  protected readonly leaveWarned = computed(() => this.warned() && this.unsaved());

  private readonly refusal = viewChild('refusal', { read: ElementRef<HTMLElement> });
  private readonly leaving = viewChild('leaving', { read: ElementRef<HTMLElement> });

  constructor() {
    // Le geste part souvent du bas de la page : son refus vient sous les yeux.
    effect(() => this.refusal()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => this.leaving()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => {
      const roomId = this.roomId();
      untracked(() => void this.load(roomId));
    });
  }

  async showTab(tab: RoomTab): Promise<void> {
    await this.router.navigate([], {
      queryParams: { onglet: tab === 'structure' ? null : tab },
      replaceUrl: true,
    });
  }

  /** La première sortie est retenue et dite ; la seconde passe. */
  canLeave(): boolean {
    if (!this.unsaved() || this.warned()) {
      return true;
    }
    this.warned.set(true);
    return false;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.unsaved()) {
      event.preventDefault();
    }
  }

  async load(roomId = this.roomId()): Promise<void> {
    if (roomId === undefined) {
      this.room.set(null);
      this.created.set(false);
      this.state.set('ready');
      return;
    }
    this.state.set('loading');
    try {
      this.room.set(await this.api.room(roomId));
      this.created.set(false);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async save(drawing: RoomDrawing): Promise<void> {
    const room = this.room();
    if (room !== null) {
      await this.play('Espace enregistré.', () =>
        this.api.correctRoom(room.id, { ...drawing, version: room.version }),
      );
      return;
    }
    await this.gesture.run('L’espace n’a pas pu être enregistré : réessayez.', async () => {
      const { id } = await this.api.drawRoom({ place: venuePlace(this.id()), ...drawing });
      this.created.set(true);
      this.notify.success('Espace enregistré.');
      await this.router.navigate(['/folie-event/lieux', this.id(), 'salles', id], {
        replaceUrl: true,
      });
    });
  }

  async move(to: 'archive' | 'restore'): Promise<void> {
    const room = this.room();
    if (room !== null) {
      await this.play(to === 'archive' ? 'Espace archivé.' : 'Espace remis en service.', () =>
        this.api.moveRoom(room.id, to, room.version),
      );
    }
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.rereading.set(true);
    try {
      if (await this.gesture.run('Le geste n’a pas abouti : réessayez.', send)) {
        this.notify.success(success);
      }
      await this.reread();
    } finally {
      this.rereading.set(false);
    }
  }

  async reread(): Promise<void> {
    const roomId = this.roomId();
    if (roomId === undefined) {
      return;
    }
    try {
      this.room.set(await this.api.room(roomId));
    } catch (error) {
      this.notify.error(error, 'L’espace n’a pas pu être relu : rechargez la page.');
    }
  }
}
