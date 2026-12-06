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
  DEFAULT_CRATE_PICKUP_DAY,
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

const PICKUP_DAY_OPTIONS: readonly { readonly value: CratePickupDay; readonly label: string }[] = [
  { value: 'same_day', label: 'Le jour même' },
  { value: 'next_day', label: 'Le lendemain' },
];

/**
 * **La récupération de contenant, pour CETTE adresse** — une consigne que le
 * commercial pose : la marchandise est laissée dans un contenant, qu'on
 * récupère à une heure dite, le jour même (par défaut) ou le lendemain.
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
  protected readonly canEdit = computed(() => this.permissions.can('delivery_procedures:write'));
  protected readonly state = signal<LoadState>('loading');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** Ce qui est enregistré ; `null` : aucun contenant à récupérer. */
  private readonly saved = signal<CrateDelivery | null>(null);
  protected readonly enabled = signal(false);
  protected readonly pickupTime = signal(NO_TIME);
  protected readonly pickupDay = signal<CratePickupDay>(DEFAULT_CRATE_PICKUP_DAY);

  protected readonly timeValid = computed(() => CRATE_PICKUP_TIME_PATTERN.test(this.pickupTime()));
  protected readonly dirty = computed(() => {
    const saved = this.saved();
    return (
      saved === null ||
      saved.pickupTime !== this.pickupTime() ||
      saved.pickupDay !== this.pickupDay()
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
    if (!this.timeValid()) {
      return;
    }
    await this.write({ pickupTime: this.pickupTime(), pickupDay: this.pickupDay() });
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
    this.pickupTime.set(crate?.pickupTime ?? NO_TIME);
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
