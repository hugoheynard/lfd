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
import {
  CRATE_PICKUP_TIME_PATTERN,
  type CrateDelivery,
  type CratePickupDay,
  type CratePickupMode,
  DEFAULT_CRATE_PICKUP_DAY,
  DEFAULT_CRATE_PICKUP_MODE,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AdminDeliveryCrateService } from '../../../comptes-clients/admin-delivery-crate.service';

type LoadState = 'loading' | 'error' | 'ready';

/** L'heure proposée quand on coche la case sans heure enregistrée. */
const NO_TIME = '';

const PICKUP_MODE_OPTIONS: readonly { readonly value: CratePickupMode; readonly label: string }[] =
  [
    { value: 'slot', label: 'Dans un créneau' },
    { value: 'fixed', label: 'À heure fixe' },
    { value: 'deadline', label: 'Avant une heure' },
  ];

/** Ce que dit le champ de l'heure, selon le mode. */
const TIME_LABELS: Readonly<Record<CratePickupMode, string>> = {
  slot: 'Récupération entre',
  fixed: 'Heure de récupération',
  deadline: 'Récupération avant',
};

const PICKUP_DAY_OPTIONS: readonly { readonly value: CratePickupDay; readonly label: string }[] = [
  { value: 'same_day', label: 'Le jour même' },
  { value: 'next_day', label: 'Le lendemain' },
];

/**
 * **La récupération de contenant, pour CETTE adresse** — une consigne que le
 * commercial pose : la marchandise est laissée dans un contenant, qu'on
 * récupère dans un créneau (par défaut), à heure fixe ou avant une heure,
 * le jour même (par défaut) ou le lendemain.
 * Affichée seulement : elle ne change pas les tournées.
 *
 * Décocher enregistre aussitôt ; une heure ou un jour s'enregistrent par le
 * bouton. Un refus s'affiche tel quel et le formulaire revient à ce qui est
 * enregistré.
 */
@Component({
  selector: 'app-delivery-crate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldTimeComponent,
  ],
  templateUrl: './delivery-crate.html',
  styleUrl: './delivery-crate.scss',
})
export class DeliveryCrate {
  private readonly service = inject(AdminDeliveryCrateService);
  private readonly permissions = inject(PermissionsStore);

  readonly companyId = input.required<string>();
  readonly addressId = input.required<string>();

  protected readonly dayOptions = PICKUP_DAY_OPTIONS;
  protected readonly modeOptions = PICKUP_MODE_OPTIONS;
  protected readonly canEdit = computed(() => this.permissions.can('delivery_procedures:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Ce qui est enregistré ; `null` : aucun contenant à récupérer. */
  private readonly saved = signal<CrateDelivery | null>(null);
  protected readonly enabled = signal(false);
  protected readonly mode = signal<CratePickupMode>(DEFAULT_CRATE_PICKUP_MODE);
  protected readonly pickupTime = signal(NO_TIME);
  protected readonly pickupEnd = signal(NO_TIME);
  protected readonly pickupDay = signal<CratePickupDay>(DEFAULT_CRATE_PICKUP_DAY);

  protected readonly timeLabel = computed(() => TIME_LABELS[this.mode()]);

  /** La consigne telle que le formulaire la dit, `null` tant qu'une heure manque. */
  private readonly draft = computed<CrateDelivery | null>(() => {
    const mode = this.mode();
    const pickupTime = this.pickupTime();
    const pickupEnd = mode === 'slot' ? this.pickupEnd() : null;
    if (!isClockTime(pickupTime) || (pickupEnd !== null && !isClockTime(pickupEnd))) {
      return null;
    }
    return { mode, pickupTime, pickupEnd, pickupDay: this.pickupDay() };
  });

  /** `HH:MM` se compare comme une chaîne. */
  protected readonly slotBackwards = computed(() => {
    const draft = this.draft();
    return draft !== null && draft.pickupEnd !== null && draft.pickupEnd <= draft.pickupTime;
  });

  protected readonly formValid = computed(() => this.draft() !== null && !this.slotBackwards());

  protected readonly dirty = computed(() => {
    const saved = this.saved();
    const draft = this.draft();
    return (
      saved === null ||
      draft === null ||
      saved.mode !== draft.mode ||
      saved.pickupTime !== draft.pickupTime ||
      saved.pickupEnd !== draft.pickupEnd ||
      saved.pickupDay !== draft.pickupDay
    );
  });

  constructor() {
    effect(() => {
      const companyId = this.companyId();
      const addressId = this.addressId();
      untracked(() => void this.load(companyId, addressId));
    });
  }

  protected async toggle(checked: boolean): Promise<void> {
    this.enabled.set(checked);
    this.refusal.set(null);
    if (!checked && this.saved() !== null) {
      await this.write(null);
    }
  }

  protected async save(): Promise<void> {
    const draft = this.draft();
    if (draft === null || this.slotBackwards()) {
      return;
    }
    await this.write(draft);
  }

  private async write(crate: CrateDelivery | null): Promise<void> {
    if (!this.canEdit() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.service.set(this.companyId(), this.addressId(), crate);
      this.saved.set(crate);
    } catch (error) {
      this.show(this.saved());
      this.refusal.set(
        httpErrorMessage(error, 'La récupération de contenant n’a pas pu être enregistrée.'),
      );
    } finally {
      this.saving.set(false);
    }
  }

  private show(crate: CrateDelivery | null): void {
    this.enabled.set(crate !== null);
    this.mode.set(crate?.mode ?? DEFAULT_CRATE_PICKUP_MODE);
    this.pickupTime.set(crate?.pickupTime ?? NO_TIME);
    this.pickupEnd.set(crate?.pickupEnd ?? NO_TIME);
    this.pickupDay.set(crate?.pickupDay ?? DEFAULT_CRATE_PICKUP_DAY);
  }

  private async load(companyId: string, addressId: string): Promise<void> {
    this.state.set('loading');
    try {
      const view = await this.service.read(companyId, addressId);
      this.saved.set(view.crate);
      this.show(view.crate);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}

function isClockTime(value: string): boolean {
  return CRATE_PICKUP_TIME_PATTERN.test(value);
}
