import { signal } from '@angular/core';
import type {
  ManualInvoiceCalculationView,
  PreviewManualInvoicePayload,
} from '@lfd/backoffice-contracts';

import { httpErrorMessage } from '@lfd/endpoints';

import type { Translated } from './manual-invoice-draft';

/** Le temps laissé à la frappe avant de demander l'aperçu. */
export const PREVIEW_DELAY_MS = 400;

/** L'aperçu : ce qui manque, en vol, le calcul rendu, ou le refus du serveur. */
export type ManualInvoicePreview =
  | { readonly state: 'incomplete'; readonly problem: string }
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly calculation: ManualInvoiceCalculationView }
  | { readonly state: 'refused'; readonly message: string };

/** Ce que l'aperçu demande au serveur : la même arithmétique que l'émission. */
export type PreviewCalculator = (
  payload: PreviewManualInvoicePayload,
) => Promise<ManualInvoiceCalculationView>;

/**
 * **L'aperçu serveur d'une saisie libre.** Demandé {@link PREVIEW_DELAY_MS}
 * ms après la dernière frappe ; une réponse dépassée par une saisie plus
 * récente est ignorée. Une saisie incomplète ne part pas : elle dit ce qui
 * manque.
 */
export class ManualInvoicePreviewScheduler {
  private readonly state = signal<ManualInvoicePreview>({ state: 'incomplete', problem: '' });
  readonly preview = this.state.asReadonly();

  private timer: ReturnType<typeof setTimeout> | null = null;
  private sequence = 0;

  private readonly calculate: PreviewCalculator;

  constructor(calculate: PreviewCalculator) {
    this.calculate = calculate;
  }

  schedule(calculation: Translated<PreviewManualInvoicePayload>): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const sequence = ++this.sequence;
    if (!calculation.ok) {
      this.state.set({ state: 'incomplete', problem: calculation.problem });
      return;
    }
    const payload = calculation.value;
    this.state.set({ state: 'loading' });
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run(payload, sequence);
    }, PREVIEW_DELAY_MS);
  }

  private async run(payload: PreviewManualInvoicePayload, sequence: number): Promise<void> {
    try {
      const calculation = await this.calculate(payload);
      if (sequence === this.sequence) {
        this.state.set({ state: 'ready', calculation });
      }
    } catch (caught) {
      if (sequence === this.sequence) {
        this.state.set({
          state: 'refused',
          message: httpErrorMessage(caught, "L'aperçu n'a pas pu être calculé."),
        });
      }
    }
  }
}
