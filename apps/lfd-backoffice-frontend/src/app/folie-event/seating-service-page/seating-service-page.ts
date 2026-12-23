import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
import type { SeatingServiceGuestView, SeatingServiceSheetView } from '@lfd/backoffice-contracts';
import { celebratingBookingsOf, clockLabel, serviceGuestName, ServiceSheet } from '@lfd/seating-ui';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { refreshWhileVisible } from '../../shared/periodic-refresh';
import { SeatingApi, sessionSubject } from '../data/seating-api';
import {
  SeatingAllergiesPanel,
  type SeatingAllergiesPanelData,
} from '../seating-allergies-panel/seating-allergies-panel';
import {
  SeatingCelebrationPanel,
  type SeatingCelebrationPanelData,
} from '../seating-celebration-panel/seating-celebration-panel';

type LoadState = 'loading' | 'error' | 'ready';

const REREAD_MS = 60_000;
/** Le droit retiré, ou la soirée disparue : ce qui était affiché ne doit plus l'être. */
const CLOSED_STATUSES: readonly number[] = [401, 403, 404];

/**
 * **La fiche de service d'une séance**, à l'écran et sur le papier. Elle se relit
 * toutes les minutes, et ne se remplace jamais sous les yeux de qui la lit : un
 * changement se signale, et un bouton l'affiche.
 *
 * 🔴 Elle porte des données de santé : rien n'en part dans l'adresse, dans un
 * message, ni dans le navigateur.
 */
@Component({
  selector: 'app-fe-seating-service-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    ServiceSheet,
  ],
  templateUrl: './seating-service-page.html',
  styleUrl: './seating-service-page.scss',
  // `styles.scss` n'imprime alors que cette page, sans le menu.
  host: { class: 'print-standalone', '[class.health-data]': 'showsAllergies()' },
})
export class SeatingServicePage {
  private readonly api = inject(SeatingApi);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly window = inject(DOCUMENT).defaultView;

  /** Le segment `:id` de la route : l'événement. */
  readonly id = input.required<string>();
  readonly sessionId = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly sheet = signal<SeatingServiceSheetView | null>(null);
  /** Lue depuis, et différente de celle qu'on affiche. */
  private readonly newer = signal<SeatingServiceSheetView | null>(null);
  protected readonly rereadFailed = signal(false);
  /** Ce que le dernier geste a fait, lu à voix haute. */
  protected readonly outcome = signal('');

  protected readonly readClock = computed(() => {
    const sheet = this.sheet();
    return sheet === null ? '' : clockLabel(sheet.readAt);
  });
  protected readonly showsAllergies = computed(() => this.sheet()?.allergiesVisible ?? false);
  protected readonly changed = computed(() => this.newer() !== null);
  protected readonly recordsAllergies = computed(
    () =>
      this.permissions.can('seating_allergies:write') && (this.sheet()?.allergiesVisible ?? false),
  );
  protected readonly recordsCelebrations = computed(() =>
    this.permissions.can('seating_plans:write'),
  );
  protected readonly bookings = computed(() => {
    const sheet = this.sheet();
    return sheet === null ? [] : celebratingBookingsOf(sheet);
  });
  private readonly subject = computed(() => sessionSubject(this.sessionId()));
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  /** Une lecture plus récente est partie : la réponse de l'ancienne ne compte plus. */
  private turn = 0;

  constructor() {
    effect(() => {
      this.sessionId();
      untracked(() => void this.load());
    });
    refreshWhileVisible(() => this.check(), REREAD_MS);
  }

  async load(): Promise<void> {
    this.state.set('loading');
    this.sheet.set(null);
    this.newer.set(null);
    this.outcome.set('');
    const turn = this.nextTurn();
    try {
      const sheet = await this.api.serviceSheet(this.subject());
      if (turn === this.turn) {
        this.show(sheet);
        this.state.set('ready');
      }
    } catch {
      if (turn === this.turn) {
        this.state.set('error');
      }
    }
  }

  /** Relit et compare. */
  async check(): Promise<void> {
    if (this.state() !== 'ready') {
      return;
    }
    const next = await this.reread();
    const shown = this.sheet();
    if (next === null || shown === null) {
      return;
    }
    const lostAllergies = shown.allergiesVisible && !next.allergiesVisible;
    if (next.fingerprint === shown.fingerprint || lostAllergies) {
      // Même contenu, seule l'heure avance ; ou le droit de lire a été retiré.
      this.show(next);
    } else {
      this.newer.set(next);
      this.outcome.set('');
    }
  }

  /** `null` : rien de neuf à montrer, et l'écran a dit pourquoi. */
  private async reread(): Promise<SeatingServiceSheetView | null> {
    const turn = this.nextTurn();
    try {
      const sheet = await this.api.serviceSheet(this.subject());
      if (turn !== this.turn) {
        return null;
      }
      this.rereadFailed.set(false);
      return sheet;
    } catch (error) {
      if (turn === this.turn) {
        this.giveUp(error);
      }
      return null;
    }
  }

  private giveUp(error: unknown): void {
    if (error instanceof HttpErrorResponse && CLOSED_STATUSES.includes(error.status)) {
      this.sheet.set(null);
      this.newer.set(null);
      this.state.set('error');
    } else {
      this.rereadFailed.set(true);
    }
  }

  private nextTurn(): number {
    this.turn += 1;
    return this.turn;
  }

  private show(sheet: SeatingServiceSheetView): void {
    this.sheet.set(sheet);
    this.newer.set(null);
    this.rereadFailed.set(false);
  }

  /** Le bouton disparaît avec le signalement : le clavier va à la fiche neuve. */
  showNewer(): void {
    const newer = this.newer();
    if (newer !== null) {
      this.show(newer);
      this.outcome.set(`Fiche de ${this.readClock()} affichée.`);
      this.content()?.nativeElement.focus();
    }
  }

  print(): void {
    this.window?.print();
  }

  async askAllergies(guest: SeatingServiceGuestView): Promise<void> {
    if (guest.allergies === undefined || !this.recordsAllergies()) {
      return;
    }
    const { closed } = this.panels.open<SeatingAllergiesPanelData, string>(SeatingAllergiesPanel, {
      data: {
        subject: this.subject(),
        guestRef: guest.ref,
        guestName: serviceGuestName(guest),
        unnamed: guest.name === null,
        held: guest.allergies,
      },
    });
    await this.settle(closed);
  }

  /** `null` : le panneau demande quelle réservation. */
  async askCelebration(bookingRef: string | null): Promise<void> {
    if (!this.recordsCelebrations()) {
      return;
    }
    const { closed } = this.panels.open<SeatingCelebrationPanelData, string>(
      SeatingCelebrationPanel,
      { data: { subject: this.subject(), bookings: this.bookings(), bookingRef } },
    );
    await this.settle(closed);
  }

  /** Son propre geste se voit tout de suite : c'est ce qu'on attend après « Enregistrer ». */
  private async settle(closed: Promise<string | undefined>): Promise<void> {
    const done = await closed;
    if (done === undefined) {
      return;
    }
    const sheet = await this.reread();
    if (sheet !== null) {
      this.show(sheet);
    }
    this.outcome.set(done);
  }
}
