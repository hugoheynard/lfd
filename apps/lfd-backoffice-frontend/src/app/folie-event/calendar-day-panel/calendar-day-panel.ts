import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieEventCalendarDayView,
  FolieEventRecurringEventView,
  FolieEventThemeView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { dayNotes, dayState } from '../data/calendar-day';
import { Gesture } from '../data/gesture';
import { choiceLabel, choiceOptions, dayLabel } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';
import { RecurringEventsService } from '../data/recurring-events.service';

export interface CalendarDayPanelData {
  readonly recurring: FolieEventRecurringEventView;
  readonly day: FolieEventCalendarDayView;
  /** Celle du calendrier montré. */
  readonly version: number;
  readonly canWrite: boolean;
}

/**
 * **Un jour du rendez-vous** : ouvrir sa date, choisir son thème, le sauter ou
 * le reprendre. Une date publiée se change sur sa page, pas ici. Ferme sur
 * `true` quand le calendrier a changé.
 */
@Component({
  selector: 'app-fe-calendar-day-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    RouterLink,
  ],
  templateUrl: './calendar-day-panel.html',
  styleUrl: './calendar-day-panel.scss',
})
export class CalendarDayPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(RecurringEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<CalendarDayPanelData>();

  protected readonly day = computed(() => this.data().day);
  protected readonly title = computed(() => {
    const { day, startTime } = this.day();
    return startTime === '' ? dayLabel(day) : `${dayLabel(day)}, ${startTime}`;
  });
  /** Le nom de son créneau, sinon celui de l'événement récurrent. */
  protected readonly name = computed(() => {
    const { slots, title } = this.data().recurring;
    return slots.find(({ id }) => id === this.day().slotId)?.title?.fr ?? title.fr;
  });
  protected readonly status = computed(() => dayState(this.day()));
  protected readonly notes = computed(() => dayNotes(this.day()).join(', '));
  protected readonly movedTo = computed(() => {
    const movedTo = this.day().date?.movedTo ?? null;
    return movedTo === null ? null : dayLabel(movedTo);
  });
  protected readonly themeName = computed(() => choiceLabel(this.day().theme));
  protected readonly handEdited = computed(() => this.day().date?.handEdited === true);
  /** Le calendrier ne touche qu'un jour à venir dont la date n'est pas encore publique. */
  readonly changeable = computed(() => {
    const { past, outOfPeriod, date } = this.day();
    const open = date === null || date.status === 'draft' || date.status === 'archived';
    return this.data().canWrite && !past && !outOfPeriod && open;
  });

  protected readonly heldByRotation = computed(() =>
    this.day().theme?.chosenByHand === false ? `${this.themeName()} (rotation)` : 'Rotation',
  );

  private readonly themeList = signal<readonly FolieEventThemeView[]>([]);
  protected readonly themesFailed = signal(false);
  protected readonly themes = computed(() => choiceOptions(this.themeList(), this.day().theme));
  /** Le thème choisi à la main ; `null` : celui de la rotation. */
  private readonly heldTheme = computed(() => {
    const { theme } = this.day();
    return theme?.chosenByHand === true ? theme.id : null;
  });
  readonly theme = linkedSignal(() => this.heldTheme());
  /** Vu et confirmé : la date a été modifiée à la main. */
  readonly evenIfEdited = signal(false);
  readonly canSaveTheme = computed(
    () =>
      this.changeable() &&
      !this.gesture.busy() &&
      (this.theme() !== this.heldTheme() || (this.handEdited() && this.evenIfEdited())),
  );
  readonly canSkip = computed(
    () => this.changeable() && !this.gesture.busy() && (!this.handEdited() || this.evenIfEdited()),
  );

  async ngOnInit(): Promise<void> {
    if (!this.changeable()) {
      return;
    }
    try {
      this.themeList.set(
        await this.programme.themes('active', this.data().recurring.legalEntityId),
      );
    } catch {
      this.themesFailed.set(true);
    }
  }

  protected close(): void {
    this.ref.close();
  }

  saveTheme(): Promise<void> {
    const { recurring, version } = this.data();
    return this.play('Thème du jour enregistré.', () =>
      this.api.chooseTheme(recurring.id, this.day(), {
        version,
        themeId: this.theme(),
        evenIfEdited: this.evenIfEdited(),
      }),
    );
  }

  skip(): Promise<void> {
    const { recurring, version } = this.data();
    return this.play('Jour sauté.', () =>
      this.api.skipDay(recurring.id, this.day(), {
        version,
        evenIfEdited: this.evenIfEdited(),
      }),
    );
  }

  resume(): Promise<void> {
    const { recurring, version } = this.data();
    return this.play('Jour repris.', () => this.api.resumeDay(recurring.id, this.day(), version));
  }

  private async play(success: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run('Le calendrier n’a pas pu être changé.', send)) {
      this.notify.success(success);
      this.ref.close(true);
    }
  }
}
