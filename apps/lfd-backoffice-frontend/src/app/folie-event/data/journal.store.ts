import { inject, Injectable, signal } from '@angular/core';
import type { FolieEventLedgerEntityView } from '@lfd/backoffice-contracts';

import { LedgerService } from './ledger.service';

/**
 * **Ce que la page du journal et la fiche d'une société partagent** — fourni
 * par la page, il vit avec elle. Des signaux plutôt que des sorties : générer
 * peut durer, et une sortie émise d'une fiche déjà fermée lève.
 */
@Injectable()
export class JournalStore {
  private readonly api = inject(LedgerService);
  private readonly list = signal<readonly FolieEventLedgerEntityView[]>([]);

  /** Les sociétés gérées, même sans aucune pièce. */
  readonly entities = this.list.asReadonly();
  /** Un fichier est en train de se générer : on ne change pas de société. */
  readonly generating = signal(false);

  /** Un échec est relancé, et la liste garde ce qu'elle avait. */
  async reload(): Promise<void> {
    this.list.set(await this.api.entities());
  }
}
