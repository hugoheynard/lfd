import type { CollectionMeansName } from "@lfd/contracts";

import {
  AccountPaymentOpening,
  type OpenedAccountPayer,
} from "../../../domain/ports/account-payment-opening.js";

/** Le côté comptable de l'accord, doublé : il note le moyen demandé, ou refuse. */
export class RecordingAccountPaymentOpening extends AccountPaymentOpening {
  readonly opened: { readonly payerId: string; readonly means: CollectionMeansName | null }[] = [];

  constructor(private readonly refusal: Error | null = null) {
    super();
  }

  open(payer: OpenedAccountPayer, means: CollectionMeansName | null): Promise<void> {
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.opened.push({ payerId: payer.id, means });
    return Promise.resolve();
  }
}
