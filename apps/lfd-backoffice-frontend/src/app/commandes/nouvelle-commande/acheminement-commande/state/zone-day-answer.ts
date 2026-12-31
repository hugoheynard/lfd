import { computed, effect, inject, signal } from '@angular/core';
import type { DeliveryDayWindowsView } from '@lfd/contracts';
import { ZONE_DAY_WINDOWS } from '../../zone-day-windows.reader';
import type { AcheminementInputs } from './acheminement-inputs';
import type { CourierAddress } from './courier-address';
import type { OrderNature } from './order-nature';

/** La grille d'une zone qui génère ses fenêtres. */
export type GeneratedDayWindows = Extract<DeliveryDayWindowsView, { source: 'generated' }>;

/**
 * **Les fenêtres que la zone livrée génère ce jour-là**, relues quand l'adresse ou le
 * jour change. À créer dans un contexte d'injection.
 */
export class ZoneDayAnswer {
  private readonly read = inject(ZONE_DAY_WINDOWS, { optional: true });

  constructor(
    private readonly inputs: Pick<AcheminementInputs, 'draft'>,
    private readonly nature: OrderNature,
    private readonly address: CourierAddress,
  ) {}

  /** Le code postal livré et le jour, quand les deux sont connus en coursier. */
  private readonly asked = computed(() => {
    if (!this.nature.isCourier()) {
      return null;
    }
    const postalCode = this.address.postalCode();
    const day = this.inputs.draft().requestedDate();
    return postalCode === '' || day === ''
      ? null
      : { postalCode, day, key: `${postalCode}@${day}` };
  });

  /** La dernière réponse, avec la demande qu'elle tranche. */
  private readonly answer = signal<{
    readonly key: string;
    readonly view: DeliveryDayWindowsView;
  } | null>(null);

  /** La grille de la demande en cours ; `null` : pas de réponse, ou zone sans grille. */
  readonly generated = computed<GeneratedDayWindows | null>(() => {
    const answer = this.answer();
    if (answer === null || answer.key !== this.asked()?.key) {
      return null;
    }
    return answer.view.source === 'generated' ? answer.view : null;
  });

  /**
   * Suit l'adresse et le jour. Une lecture en échec se lit comme « du commercial » : la
   * passation juge de toute façon, et son refus nomme les fenêtres admises.
   */
  follow(): void {
    effect(() => {
      const asked = this.asked();
      if (asked === null || this.read === null) {
        return;
      }
      const { key } = asked;
      this.read(asked.postalCode, asked.day).then(
        (view) => this.answer.set({ key, view }),
        () => this.answer.set({ key, view: { zoneId: null, source: 'commercial' } }),
      );
    });
  }
}
