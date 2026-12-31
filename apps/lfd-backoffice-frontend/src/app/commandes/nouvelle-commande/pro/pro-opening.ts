import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';

import { serverMessageOf } from '../../../production/server-message';
import type { CartStore } from '../cart.store';
import { optionGroupsIndexOf } from '../customer-shelf-prices';
import type { DraftStore } from '../draft.store';
import type { OrderEntryCustomer } from '../order-entry-customer';
import type { ProDrafting } from './pro-drafting';
import type { ProEntryContext } from './pro-entry-context';
import type { ProOrder } from './pro-order-request';
import type { ProReadings } from './pro-readings';

/** Ce que l'ouverture lit et remplit. */
export interface ProOpeningInputs {
  readonly cart: CartStore;
  readonly draft: DraftStore;
  readonly readings: ProReadings;
  readonly drafting: ProDrafting<ProOrder>;
  readonly context: ProEntryContext;
}

/** **Ouvrir la saisie d'une société** : tout lire, préremplir, reprendre son brouillon. */
export class ProOpening {
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  /** Le refus du serveur à l'ouverture, quand il en a dit un. */
  readonly error = signal<string | null>(null);

  constructor(private readonly inputs: ProOpeningInputs) {}

  async open(companyId: string): Promise<void> {
    const { readings, drafting } = this.inputs;
    this.state.set('loading');
    this.error.set(null);
    try {
      const [company, saved] = await Promise.all([
        readings.read(companyId),
        drafting.keeper.open(companyId),
      ]);
      if (company === null) {
        this.state.set('error');
        return;
      }
      this.prefill(company);
      if (saved !== null) {
        drafting.restore(saved);
      }
      this.readTerms(companyId, company);
      this.state.set('ready');
    } catch (error) {
      this.error.set(error instanceof HttpErrorResponse ? serverMessageOf(error) : null);
      this.state.set('error');
    }
  }

  /** Pré-rempli par le payeur ; un brouillon repris garde le sien. */
  private prefill(company: OrderEntryCustomer): void {
    const { cart, draft, readings, context } = this.inputs;
    cart.offerOptions(optionGroupsIndexOf(readings.shelfPrices()));
    const onAccount =
      company.settlesOnAccount || accountOnly(company) || context.origin() === 'counter';
    draft.chooseSettlement(onAccount ? 'account' : 'link');
  }

  /** Ce que la société exige ou permet, lu à part : un échec n'empêche pas la saisie. */
  private readTerms(companyId: string, company: OrderEntryCustomer): void {
    const { draft, readings } = this.inputs;
    void readings.readExternalOrderNumber(companyId);
    // Un brouillon repris ne rouvre pas le lien à qui ne peut régler qu'au compte.
    if (accountOnly(company)) {
      draft.settlement.set('account');
    }
    if (company.payerIsPublic) {
      void readings.readCommitment(companyId).then((requirements) => {
        if (requirements !== null && draft.commitmentServiceCode() === '') {
          draft.commitmentServiceCode.set(requirements.defaultServiceCode);
        }
      });
    }
  }
}

function accountOnly(company: OrderEntryCustomer): boolean {
  return company.payerIsPublic || company.payerIsInHouse;
}
