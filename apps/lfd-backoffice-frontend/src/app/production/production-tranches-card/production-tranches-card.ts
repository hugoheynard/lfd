import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  MAX_FIXED_TRANCHES,
  MAX_PRODUCTION_WAVE_LABEL_LENGTH,
  MAX_PRODUCTION_WAVES,
  PRODUCTION_TRANCHE_MODES,
  type ProductionTrancheMode,
  type ProductionTranchesView,
  type ProductionWaveView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldButtonIconComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { ProductionSettingsService } from '../production-settings.service';

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/u;

const MODE_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'computed', label: 'Calculées' },
  { value: 'fixed', label: 'Fixes' },
  { value: 'waves', label: 'Vagues' },
];

function isMode(value: string): value is ProductionTrancheMode {
  return (PRODUCTION_TRANCHE_MODES as readonly string[]).includes(value);
}

/** Les heures triées, sans doublon — l'ordre d'affichage comme celui de l'envoi. */
export function sortedTranches(times: readonly string[]): string[] {
  return [...new Set(times)].sort();
}

/** Les vagues triées par heure de début — l'ordre du serveur, et celui de l'envoi. */
export function sortedWaves(waves: readonly ProductionWaveView[]): ProductionWaveView[] {
  return [...waves].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

function wavesKey(waves: readonly ProductionWaveView[]): string {
  return waves.map((wave) => `${wave.startsAt}=${wave.label}`).join('|');
}

/**
 * **Les tranches de production** (plan
 * `documentation/fournil/le-previsionnel.md`, §4, lot T1) —
 * fixes, réglées ici, calculées sur les échéances moins les marges du
 * commerce, ou des vagues nommées (« Matin » à 05:00), rangées comme les fixes
 * sur leurs heures de début (`documentation/fournil/plan-tranches-nommees.md`).
 *
 * Un brouillon local, relu de la vue à chaque rechargement du parent : rien
 * ne part avant « Enregistrer », qui n'est cliquable que si le brouillon
 * diffère de ce qui est servi. La forme (HH:mm, doublon, borne de 8, nom
 * de 30 caractères) est tenue ici ; la règle est celle du domaine, dont le
 * refus s'affiche tel quel.
 */
@Component({
  selector: 'app-production-tranches-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldButtonIconComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldTimeComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './production-tranches-card.html',
  styleUrl: './production-tranches-card.scss',
})
export class ProductionTranchesCard {
  private readonly api = inject(ProductionSettingsService);

  readonly tranches = input.required<ProductionTranchesView>();
  readonly canWrite = input.required<boolean>();
  /** Après un enregistrement accepté : le parent relit. */
  readonly saved = output();

  protected readonly modeOptions = MODE_OPTIONS;
  protected readonly max = MAX_FIXED_TRANCHES;
  protected readonly maxWaves = MAX_PRODUCTION_WAVES;
  protected readonly maxLabel = MAX_PRODUCTION_WAVE_LABEL_LENGTH;

  protected readonly mode = linkedSignal<ProductionTrancheMode>(() => this.tranches().mode);
  protected readonly times = linkedSignal<readonly string[]>(() =>
    sortedTranches(this.tranches().fixedTranches),
  );
  protected readonly waves = linkedSignal<readonly ProductionWaveView[]>(() =>
    sortedWaves(this.tranches().waves ?? []),
  );
  protected readonly newTime = signal('');
  protected readonly newWaveLabel = signal('');
  protected readonly newWaveStart = signal('');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly canAddTime = computed(
    () =>
      this.canWrite() &&
      HH_MM.test(this.newTime()) &&
      !this.times().includes(this.newTime()) &&
      this.times().length < MAX_FIXED_TRANCHES,
  );

  protected readonly canAddWave = computed(() => {
    const label = this.newWaveLabel().trim();
    const start = this.newWaveStart();
    const waves = this.waves();
    return (
      this.canWrite() &&
      label.length > 0 &&
      label.length <= MAX_PRODUCTION_WAVE_LABEL_LENGTH &&
      HH_MM.test(start) &&
      waves.length < MAX_PRODUCTION_WAVES &&
      !waves.some((wave) => wave.startsAt === start || wave.label === label)
    );
  });

  /**
   * Le mode fixe demande au moins une heure, le mode vagues au moins une
   * vague : sans elles, il n'y aurait pas d'heure de sortie.
   */
  protected readonly missingTime = computed(
    () =>
      (this.mode() === 'fixed' && this.times().length === 0) ||
      (this.mode() === 'waves' && this.waves().length === 0),
  );

  protected readonly dirty = computed(() => {
    const served = this.tranches();
    return (
      this.mode() !== served.mode ||
      this.times().join(',') !== sortedTranches(served.fixedTranches).join(',') ||
      wavesKey(this.waves()) !== wavesKey(sortedWaves(served.waves ?? []))
    );
  });

  protected setMode(value: string): void {
    if (isMode(value)) {
      this.mode.set(value);
    }
  }

  protected addTime(): void {
    if (!this.canAddTime()) {
      return;
    }
    this.times.set(sortedTranches([...this.times(), this.newTime()]));
    this.newTime.set('');
  }

  protected removeTime(time: string): void {
    this.times.set(this.times().filter((t) => t !== time));
  }

  protected addWave(): void {
    if (!this.canAddWave()) {
      return;
    }
    const wave = { label: this.newWaveLabel().trim(), startsAt: this.newWaveStart() };
    this.waves.set(sortedWaves([...this.waves(), wave]));
    this.newWaveLabel.set('');
    this.newWaveStart.set('');
  }

  protected removeWave(startsAt: string): void {
    this.waves.set(this.waves().filter((wave) => wave.startsAt !== startsAt));
  }

  protected async save(): Promise<void> {
    if (!this.canWrite() || !this.dirty() || this.missingTime() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await this.api.saveTranches({
        mode: this.mode(),
        fixedTranches: [...this.times()],
        waves: this.waves().map((wave) => ({ label: wave.label, startsAt: wave.startsAt })),
      });
      this.saved.emit();
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'Les tranches n’ont pas pu être enregistrées.'));
    } finally {
      this.busy.set(false);
    }
  }
}
