import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { requiredError } from '@angular/forms/signals';
import type {
  PlanArrestFallbackDaysBefore,
  ProductionAutomaticCloseView,
  ProductionPlanArrestPayload,
  ProductionPlanArrestView,
} from '@lfd/backoffice-contracts';
import { clockTimeSchema } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { ProductionSettingsService } from '../../../production-settings.service';
import {
  effectiveFallback,
  fallbackWaitsForNobody,
  momentInSentence,
} from '../../plan-arrest-words';

type ArrestMode = ProductionPlanArrestView['mode'];

/** Charge d'ouverture : le réglage en vigueur, et l'heure d'arrêt du plan. */
export interface PlanArrestDialogData {
  readonly arrest: ProductionPlanArrestView;
  /** `null` : aucune heure limite générale — le manuel ne se choisit pas. */
  readonly planStop: ProductionAutomaticCloseView | null;
}

/** Ce que le choix en cours changera. */
interface ArrestEffect {
  readonly text: string;
  readonly warns: boolean;
}

const DAY_OPTIONS: readonly FoldSelectOption<PlanArrestFallbackDaysBefore>[] = [
  { value: 1, label: 'La veille' },
  { value: 0, label: 'Le jour même' },
];

const BACK_TO_AUTOMATIC =
  'Si l’heure limite est déjà passée, le plan du lendemain s’arrêtera dans les cinq minutes. Un plan d’aujourd’hui encore ouvert restera à arrêter à la main.';

/**
 * **Automatique ou manuel, et l'arrêt de secours** (`documentation/fournil/arret-du-plan.md`).
 *
 * Le jour et l'heure du secours s'ouvrent VIDES et sont obligatoires : aucune
 * valeur n'est proposée (décidé par Hugo le 2026-12-27). Le dialogue dit le
 * jour et l'heure obtenus avant d'enregistrer, parce que l'heure d'arrêt
 * l'emporte quand elle est plus tardive.
 */
@Component({
  selector: 'app-plan-arrest-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
  ],
  templateUrl: './plan-arrest-dialog.html',
  styleUrl: './plan-arrest-dialog.scss',
})
export class PlanArrestDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly api = inject(ProductionSettingsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);

  readonly data = input.required<PlanArrestDialogData>();

  private readonly currentFallback = computed(() => {
    const { arrest } = this.data();
    return arrest.mode === 'manual' ? arrest.fallback : null;
  });

  protected readonly dayOptions = DAY_OPTIONS;
  protected readonly modeOptions = computed<readonly FoldSelectOption<ArrestMode>[]>(() => [
    { value: 'automatic', label: 'Automatique, à l’heure limite' },
    {
      value: 'manual',
      label: 'Manuel, par une personne',
      disabled: this.data().planStop === null,
    },
  ]);

  protected readonly mode = linkedSignal<ArrestMode>(() => this.data().arrest.mode);
  protected readonly fallbackDay = linkedSignal<PlanArrestFallbackDaysBefore | null>(
    () => this.currentFallback()?.daysBefore ?? null,
  );
  protected readonly fallbackTime = linkedSignal(() => this.currentFallback()?.time ?? '');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);
  /** Un enregistrement a été tenté : les champs manquants se disent. */
  protected readonly attempted = signal(false);

  protected readonly dayErrors = computed(() =>
    this.fallbackDay() === null
      ? [requiredError({ message: 'Choisissez la veille ou le jour même.' })]
      : [],
  );
  protected readonly timeErrors = computed(() =>
    clockTimeSchema.safeParse(this.fallbackTime()).success
      ? []
      : [requiredError({ message: 'Indiquez une heure, par exemple au format 00:00.' })],
  );

  /** Le réglage saisi ; `null` tant qu'il manque le jour ou l'heure du secours. */
  private readonly payload = computed<ProductionPlanArrestPayload | null>(() => {
    if (this.mode() === 'automatic') {
      return { mode: 'automatic' };
    }
    const daysBefore = this.fallbackDay();
    return daysBefore === null || this.timeErrors().length > 0
      ? null
      : { mode: 'manual', fallback: { daysBefore, time: this.fallbackTime() } };
  });

  private readonly changed = computed(() => {
    const before = this.currentFallback();
    return (
      this.mode() !== this.data().arrest.mode ||
      (this.mode() === 'manual' &&
        (this.fallbackDay() !== before?.daysBefore || this.fallbackTime() !== before.time))
    );
  });
  protected readonly canSubmit = computed(() => this.changed() && !this.saving());

  protected readonly effect = computed<ArrestEffect | null>(() => {
    const payload = this.payload();
    const { arrest, planStop } = this.data();
    if (payload === null) {
      return null;
    }
    if (payload.mode === 'automatic') {
      return arrest.mode === 'manual' ? { text: BACK_TO_AUTOMATIC, warns: true } : null;
    }
    if (planStop === null) {
      return null;
    }
    const when = momentInSentence(effectiveFallback(payload.fallback, planStop));
    return fallbackWaitsForNobody(payload.fallback, planStop)
      ? {
          text: `L’arrêt de secours tomberait ${when}, l’heure d’arrêt du plan : la plus tardive des deux compte. Le plan n’attendrait personne. Choisissez une heure plus tardive pour laisser le temps de l’arrêter à la main.`,
          warns: true,
        }
      : {
          text: `Le plan pourra être arrêté à la main dès ${momentInSentence(planStop)}. Si personne ne le fait, il s’arrêtera seul ${when}. Si cette heure est déjà passée pour un plan encore ouvert, il restera à arrêter à la main.`,
          warns: false,
        };
  });

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    this.attempted.set(true);
    const payload = this.payload();
    if (payload === null) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.savePlanArrest(payload);
      this.notify.success(
        payload.mode === 'manual'
          ? 'Le plan s’arrête désormais à la main.'
          : 'Le plan s’arrête désormais tout seul.',
      );
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'L’arrêt du plan n’a pas pu être enregistré.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
