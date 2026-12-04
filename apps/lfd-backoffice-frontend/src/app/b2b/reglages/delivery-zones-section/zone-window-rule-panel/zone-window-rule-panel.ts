import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { minutesOfDay, type DeliveryZoneWindowRulePayload, type Weekday } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
} from 'fold-ng';

import { WEEKDAY_CHOICES, weekdayLabel } from '../../weekday-choices';

/** Ce qu'on ouvre : une règle à modifier, ou `null` pour en poser une neuve. */
export interface ZoneWindowRulePanelData {
  readonly rule: DeliveryZoneWindowRulePayload | null;
}

/** La valeur du choix « tous les jours » — un `Weekday` ne peut pas la valoir. */
const ANY_DAY = 'any';
type DayChoice = Weekday | typeof ANY_DAY;

/** Une règle neuve s'ouvre sur la matinée, découpée à l'heure. */
const DEFAULTS = { startTime: '06:00', endTime: '09:00', slotMinutes: 60 } as const;

/** Bornes du pas : en deçà on ne livre personne, au-delà ce n'est plus une fenêtre. */
const MIN_STEP = 5;
const MAX_STEP = 240;

/**
 * **Une règle de la grille d'une zone** — la forme du panneau des créneaux
 * publics du retrait (`slot-rule-panel`), sans capacité (D4 du plan
 * `plan-fenetres-par-zone.md`).
 *
 * 🔴 Ici, un pas qui ne divise pas la plage est **refusé** avant d'être envoyé,
 * là où le retrait le tolère : le serveur le refuse (la base porte la même
 * contrainte), et un dernier morceau tronqué serait une fenêtre que personne
 * n'a voulue.
 */
@Component({
  selector: 'app-zone-window-rule-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
  ],
  templateUrl: './zone-window-rule-panel.html',
  styleUrl: './zone-window-rule-panel.scss',
})
export class ZoneWindowRulePanel {
  private readonly ref = inject(FoldPanelRef<DeliveryZoneWindowRulePayload>);

  readonly data = input<ZoneWindowRulePanelData | undefined>(undefined);

  protected readonly dayOptions: readonly { readonly value: DayChoice; readonly label: string }[] =
    [{ value: ANY_DAY, label: 'Tous les jours' }, ...WEEKDAY_CHOICES];
  protected readonly minStep = MIN_STEP;
  protected readonly maxStep = MAX_STEP;

  protected readonly weekday = signal<Weekday | null>(null);
  protected readonly startTime = signal<string>(DEFAULTS.startTime);
  protected readonly endTime = signal<string>(DEFAULTS.endTime);
  protected readonly slotMinutes = signal<number | null>(DEFAULTS.slotMinutes);
  protected readonly badge = signal('');

  protected readonly isCreate = computed(() => (this.data()?.rule ?? null) === null);
  protected readonly heading = computed(() =>
    this.isCreate() ? 'Nouvelle règle de fenêtres' : 'Modifier la règle',
  );

  private readonly span = computed(
    () => minutesOfDay(this.endTime()) - minutesOfDay(this.startTime()),
  );

  /** Combien de morceaux la découpe produit — 0 quand la plage ou le pas ne tient pas. */
  protected readonly slotCount = computed(() => {
    const step = this.slotMinutes();
    const span = this.span();
    return step === null || step <= 0 || span <= 0 ? 0 : Math.floor(span / step);
  });

  /** Le reste que la découpe laisserait tomber : refusé ici comme au serveur. */
  protected readonly leftover = computed(() => {
    const step = this.slotMinutes();
    const span = this.span();
    return step === null || step <= 0 || span <= 0 ? 0 : span % step;
  });

  /** La règle en une phrase, relue avant de la poser. */
  protected readonly recap = computed(() => {
    const count = this.slotCount();
    if (count === 0) {
      return "Cette règle n'ouvre aucune fenêtre : la fin doit suivre le début, et le pas tenir dans la plage.";
    }
    const step = String(this.slotMinutes() ?? 0);
    return `${weekdayLabel(this.weekday())} : ${String(count)} créneau${count > 1 ? 'x' : ''} de ${step} min de ${this.startTime()} à ${this.endTime()}, soit ${String(count + 1)} échéances.`;
  });

  /** Un badge vide n'est pas un badge : le domaine refuse la chaîne vide. */
  protected readonly trimmedBadge = computed(() => {
    const badge = this.badge().trim();
    return badge === '' ? null : badge;
  });

  protected readonly canSubmit = computed(() => this.slotCount() > 0 && this.leftover() === 0);

  constructor() {
    // `data` est fixé à l'ouverture et ne change plus : préremplir une fois.
    effect(() => {
      const rule = this.data()?.rule ?? null;
      if (rule === null) {
        return;
      }
      this.weekday.set(rule.weekday);
      this.startTime.set(rule.startTime);
      this.endTime.set(rule.endTime);
      this.slotMinutes.set(rule.slotMinutes);
      this.badge.set(rule.badge ?? '');
    });
  }

  protected readonly dayChoice = computed<DayChoice>(() => this.weekday() ?? ANY_DAY);

  protected onDay(choice: DayChoice): void {
    this.weekday.set(choice === ANY_DAY ? null : choice);
  }

  protected submit(): void {
    const step = this.slotMinutes();
    if (!this.canSubmit() || step === null) {
      return;
    }
    this.ref.close({
      weekday: this.weekday(),
      startTime: this.startTime(),
      endTime: this.endTime(),
      slotMinutes: step,
      badge: this.trimmedBadge(),
    });
  }

  protected cancel(): void {
    this.ref.close();
  }
}
