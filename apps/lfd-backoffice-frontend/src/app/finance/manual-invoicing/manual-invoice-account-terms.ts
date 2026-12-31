import { inject, signal } from '@angular/core';
import type { ManualOnAccountTermsView } from '@lfd/backoffice-contracts';

import { day } from '../../comptabilite/invoice-dossier-format';
import { ManualInvoicesService } from './manual-invoices.service';

/**
 * **Ce que « Au compte » fera pour le client choisi** : lu au serveur, qui
 * juge par le code de l'émission. Illisible ou pas encore lu, la carte garde sa
 * phrase générale et l'émission tranchera. À construire dans un contexte
 * d'injection.
 */
export class ManualInvoiceAccountTerms {
  private readonly api = inject(ManualInvoicesService);
  private readonly state = signal<ManualOnAccountTermsView | null>(null);
  readonly terms = this.state.asReadonly();
  private asked = 0;

  async read(legalEntityId: string | null, companyId: string | null): Promise<void> {
    const request = (this.asked += 1);
    this.state.set(null);
    if (legalEntityId === null || companyId === null) {
      return;
    }
    const answer = await this.api.onAccountTerms(legalEntityId, companyId).catch(() => null);
    // Un client choisi entre-temps : la réponse de l'ancien ne compte plus.
    if (request === this.asked) {
      this.state.set(answer);
    }
  }
}

/** La phrase de la carte « Au compte », pour ce client. */
export function accountDescription(terms: ManualOnAccountTermsView | null, quote: boolean): string {
  if (terms === null) {
    return 'Une facture à part, payée comme il paie d’habitude : prélèvement, virement ou lien de carte.';
  }
  if (terms.refusal !== null) {
    return quote ? `Sera refusé au moment de facturer. ${terms.refusal}` : terms.refusal;
  }
  switch (terms.means) {
    case 'sepa_debit':
      return quote
        ? 'Une facture à part, prélevée avec ses autres factures au prélèvement qui suivra.'
        : `Une facture à part, émise maintenant. Elle sera prélevée${
            terms.collectionDay === null ? '' : ` le ${day(terms.collectionDay)}`
          }, avec ses autres factures.`;
    case 'bank_transfer':
      return 'Une facture à part, qu’il règle par virement, comme d’habitude.';
    case 'card_link':
      return 'Une facture à part, qu’il règle par carte avec le lien reçu.';
  }
}
