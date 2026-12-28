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
import type {
  SeatingRoomView,
  SeatingSetupView,
  SeatingTableModelView,
} from '@lfd/backoffice-contracts';
import { type SetupDrawing, SetupEditor } from '@lfd/seating-ui';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { Gesture } from '../data/gesture';
import { SeatingApi, venuePlace } from '../data/seating-api';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Une mise en place** : poser ses tables dans l'espace, figé dessous. Une neuve part de rien,
 * ou d'une copie. Après chaque geste, réussi ou refusé, elle est relue ; un dessin refusé reste
 * à l'écran tant que personne d'autre ne l'a changée.
 */
@Component({
  selector: 'app-fe-seating-setup-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Pas de `RouterLink` : il se poserait AUSSI sur `fold-back-link`, qui a déjà le
  // sien. Un clic partirait deux fois, et la seconde sortie passerait la garde.
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    SetupEditor,
  ],
  templateUrl: './seating-setup-page.html',
  styleUrl: './seating-setup-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class SeatingSetupPage implements HasPendingChanges {
  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  protected readonly gesture = new Gesture();

  /** Le segment `:id` de la route : le lieu. */
  readonly id = input.required<string>();
  readonly roomId = input.required<string>();
  /** Le segment `:setupId` ; absent : une mise en place neuve. */
  readonly setupId = input<string>();
  /** `?copie=` : celle dont une neuve prend les tables. */
  readonly copie = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly room = signal<SeatingRoomView | null>(null);
  protected readonly setup = signal<SeatingSetupView | null>(null);
  protected readonly copied = signal<SetupDrawing | null>(null);
  /** La bibliothèque du lieu : ce qu'on pose en un clic. */
  protected readonly models = signal<readonly SeatingTableModelView[]>([]);
  protected readonly rereading = signal(false);
  protected readonly busy = computed(() => this.gesture.busy() || this.rereading());
  protected readonly canWrite = computed(() => this.permissions.can('seating_plans:write'));
  /** Archivée, elle se corrige encore : un espace rétréci la bloquerait pour toujours. */
  protected readonly editable = computed(() => this.canWrite() && this.room()?.archived === false);
  protected readonly back = computed(() => [
    '/folie-event/lieux',
    this.id(),
    'salles',
    this.roomId(),
  ]);
  protected readonly backTab = { onglet: 'mises-en-place' };

  private readonly editor = viewChild(SetupEditor);
  /** Elle vient d'être créée : on part vers son adresse, rien ne se perd. */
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
      const place = this.id();
      untracked(() => void this.loadModels(place));
    });
    effect(() => {
      this.roomId();
      this.setupId();
      this.copie();
      untracked(() => void this.load());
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

  async load(): Promise<void> {
    const [roomId, setupId, copie] = [this.roomId(), this.setupId(), this.copie()];
    this.state.set('loading');
    try {
      const [room, setup, model] = await Promise.all([
        this.api.room(roomId),
        setupId === undefined ? null : this.api.setup(setupId),
        setupId !== undefined || copie === undefined ? null : this.api.setup(copie),
      ]);
      // Une adresse qui mêle deux espaces montrerait des tables sur le mauvais sol.
      if ([setup, model].some((held) => held !== null && held.roomId !== roomId)) {
        this.state.set('error');
        return;
      }
      this.room.set(room);
      this.setup.set(setup);
      this.copied.set(model === null ? null : copyOf(model, room));
      this.created.set(false);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Une bibliothèque illisible n'empêche pas de poser une table ordinaire : on le dit. */
  private async loadModels(venueId: string): Promise<void> {
    if (!this.canWrite()) {
      return;
    }
    try {
      const models = await this.api.tableModels(venuePlace(venueId));
      this.models.set(models.filter(({ archived }) => !archived));
    } catch (error) {
      this.notify.error(error, 'La bibliothèque de tables n’a pas pu être lue.');
    }
  }

  async save(drawing: SetupDrawing): Promise<void> {
    const setup = this.setup();
    if (setup !== null) {
      await this.correct(setup, drawing);
      return;
    }
    await this.gesture.run(
      'La mise en place n’a pas pu être enregistrée : réessayez.',
      async () => {
        const { id } = await this.api.drawSetup(this.roomId(), drawing);
        this.created.set(true);
        this.notify.success('Mise en place enregistrée.');
        await this.router.navigate([...this.back(), 'mises-en-place', id], { replaceUrl: true });
      },
    );
  }

  private async correct({ id, version }: SeatingSetupView, drawing: SetupDrawing): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.rereading.set(true);
    try {
      const done = await this.gesture.run('Le geste n’a pas abouti : réessayez.', () =>
        this.api.correctSetup(id, { ...drawing, version }),
      );
      if (done) {
        this.notify.success('Mise en place enregistrée.');
      }
      await this.reread(id);
    } finally {
      this.rereading.set(false);
    }
  }

  /** L'espace aussi : un refus vient souvent de murs déplacés entre-temps. */
  private async reread(id: string): Promise<void> {
    try {
      const [room, setup] = await Promise.all([this.api.room(this.roomId()), this.api.setup(id)]);
      this.room.set(room);
      this.setup.set(setup);
    } catch (error) {
      this.notify.error(error, 'La mise en place n’a pas pu être relue : rechargez la page.');
    }
  }
}

/** Un nom ne sert qu'une fois parmi celles en service : la copie prend le premier libre. */
function copyOf({ name, tables }: SeatingSetupView, { setups }: SeatingRoomView): SetupDrawing {
  const taken = new Set(setups.map((held) => held.name));
  let copy = `${name} (copie)`;
  for (let rank = 2; taken.has(copy); rank += 1) {
    copy = `${name} (copie ${rank})`;
  }
  return { name: copy, tables };
}
