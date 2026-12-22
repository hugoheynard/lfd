import { inject, Injectable } from '@angular/core';
import type {
  FolieEventBusinessLedgerAccountView,
  FolieEventLedgerEntityView,
  FolieEventLedgerExportCreatedView,
  FolieEventLedgerSettings,
  FolieEventLedgerSettingsView,
  OpenFolieEventBusinessLedgerAccountPayload,
  SetFolieEventLedgerSettingsPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const LEDGER = 'ledger';

/**
 * **Le journal des ventes de la billetterie** (`plan-e5.md`, § 12.7) : ce qui
 * attend le journal, les fichiers gardés, les réglages et les comptes des
 * sociétés clientes.
 */
@Injectable({ providedIn: 'root' })
export class LedgerService {
  private readonly api = inject(FolieEventApi);

  /** Les sociétés gérées, même sans aucune pièce : leurs comptes se règlent d’avance. */
  entities(): Promise<readonly FolieEventLedgerEntityView[]> {
    return this.api.get([LEDGER, 'exports']);
  }

  /** `null` : le journal de la société n'est pas réglé. */
  async settings(legalEntityId: string): Promise<FolieEventLedgerSettings | null> {
    const view = await this.api.get<FolieEventLedgerSettingsView>([
      LEDGER,
      'settings',
      legalEntityId,
    ]);
    return view.settings;
  }

  setSettings(legalEntityId: string, payload: SetFolieEventLedgerSettingsPayload): Promise<void> {
    return this.api.put([LEDGER, 'settings', legalEntityId], payload);
  }

  businessAccounts(legalEntityId: string): Promise<readonly FolieEventBusinessLedgerAccountView[]> {
    return this.api.get([LEDGER, 'business-accounts'], { legalEntityId });
  }

  openBusinessAccount(
    legalEntityId: string,
    siren: string,
    payload: OpenFolieEventBusinessLedgerAccountPayload,
  ): Promise<void> {
    return this.api.put([LEDGER, 'business-accounts', legalEntityId, siren], payload);
  }

  /** Génère le fichier des pièces prêtes, sous la clé du geste, et rend son identifiant. */
  async generate(legalEntityId: string, intentKey: string): Promise<string> {
    const { id } = await this.api.send<FolieEventLedgerExportCreatedView>(
      [LEDGER, 'exports'],
      { legalEntityId },
      intentKey,
    );
    return id;
  }

  /**
   * L'export fiscal : une ligne par billet vendu, offert ou gratuit, du premier
   * au dernier jour compris (366 au plus). Relu à chaque appel, jamais gardé.
   */
  fiscalExport(legalEntityId: string, from: string, to: string): Promise<Blob> {
    return this.api.file(['fiscal-export'], { legalEntityId, from, to });
  }

  /** Le fichier gardé, à l'identique à chaque fois. */
  file(exportId: string): Promise<Blob> {
    return this.api.file([LEDGER, 'exports', exportId, 'file']);
  }
}
