import { inject, signal } from '@angular/core';
import type { ManualInvoiceSettingsView } from '@lfd/backoffice-contracts';

import { httpErrorMessage } from '@lfd/endpoints';

import { ManualInvoicingReferencesService } from './manual-invoicing-references.service';

/** Le moyen proposé d'emblée par une entité, tel que la saisie l'offre. */
export type DefaultPaymentChoice = Exclude<
  ManualInvoiceSettingsView['defaultPaymentChoice'],
  'link'
>;

/**
 * **Les réglages de l'entité choisie** dans une saisie libre : son délai de
 * paiement, la validité de ses devis et son moyen par défaut. Leur échec
 * n'empêche pas la saisie : il se dit, et le virement est proposé. À
 * construire dans un contexte d'injection (un champ de composant).
 */
export class ManualInvoiceEntitySettings {
  private readonly references = inject(ManualInvoicingReferencesService);

  private readonly failure = signal<string | null>(null);
  private readonly due = signal<number | null>(null);
  private readonly validity = signal<number | null>(null);
  readonly error = this.failure.asReadonly();
  readonly dueDays = this.due.asReadonly();
  readonly validityDays = this.validity.asReadonly();

  /**
   * Lit les réglages de `legalEntityId` ; rend son moyen par défaut, ou
   * `null` si la lecture a échoué ou si l'entité n'est plus la choisie.
   */
  async read(
    legalEntityId: string,
    chosen: () => string | null,
  ): Promise<DefaultPaymentChoice | null> {
    this.failure.set(null);
    try {
      const settings = await this.references.settings(legalEntityId);
      if (chosen() !== legalEntityId) {
        return null;
      }
      this.due.set(settings.paymentDueDays);
      this.validity.set(settings.quoteValidityDays);
      // Le lien de paiement n'est pas encore offert (L8) : le virement le remplace.
      return settings.defaultPaymentChoice === 'link' ? 'transfer' : settings.defaultPaymentChoice;
    } catch (caught) {
      this.failure.set(
        httpErrorMessage(
          caught,
          "Les réglages de l'entité sont illisibles : le virement est proposé.",
        ),
      );
      return null;
    }
  }
}
