import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BlockedRevenueView,
  ClosureInvoicesTableView,
  CollectionProcedureListView,
  CollectionProcedureView,
  SendInvoiceNoticesPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * Le chemin de « Envoyer aux clients » (plan § 14.5), sous `admin/accounting`.
 * La route est bâtie en parallèle côté API : une constante, pour la corriger
 * d'un mot si elle diffère.
 */
export const SEND_INVOICE_NOTICES_PATH = 'collection-procedure/send-invoice-notices';

/**
 * Ce qu'une lecture de procédure désigne : la procédure de la table
 * (entité × clôture), ou l'entité seule — la règle du § 4.3 choisit alors le
 * lot (les anciennes adresses `?entite=&lot=`).
 */
export type ProcedureAddress =
  { readonly procedureId: string } | { readonly legalEntityId: string };

/**
 * **La procédure de prélèvement** — la table des procédures (§ 11) et la
 * lecture d'état d'une procédure (plan
 * `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * S1), et « Envoyer aux clients » les factures retenues d'une clôture (§ 14).
 */
@Injectable({ providedIn: 'root' })
export class CollectionProcedureService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/accounting`;

  /** L'état des quatre onglets ; `batchId` épingle le lot suivi (404 s'il n'est pas de l'entité). */
  async read(address: ProcedureAddress, batchId: string | null): Promise<CollectionProcedureView> {
    const params: Record<string, string> = {
      ...address,
      ...(batchId === null ? {} : { batchId }),
    };
    return firstValueFrom(
      this.http.get<CollectionProcedureView>(`${this.base}/collection-procedure`, { params }),
    );
  }

  /** Les procédures de l'entité ; `includeClosed` ajoute les closes des trois derniers mois. */
  async list(legalEntityId: string, includeClosed: boolean): Promise<CollectionProcedureListView> {
    const params = { legalEntityId, includeClosed: String(includeClosed) };
    return firstValueFrom(
      this.http.get<CollectionProcedureListView>(`${this.base}/collection-procedures`, { params }),
    );
  }

  /** L'argent bloqué de l'entité, par raison. */
  async blockedRevenue(legalEntityId: string): Promise<BlockedRevenueView> {
    return firstValueFrom(
      this.http.get<BlockedRevenueView>(`${this.base}/collection-procedure/blocked-revenue`, {
        params: { legalEntityId },
      }),
    );
  }

  /** Les factures d'une clôture, une ligne par facture (§ 13) : émises et à venir. */
  async invoicesTable(
    legalEntityId: string,
    periodClosesAt: string,
  ): Promise<ClosureInvoicesTableView> {
    const params = { legalEntityId, periodClosesAt };
    return firstValueFrom(
      this.http.get<ClosureInvoicesTableView>(`${this.base}/collection-procedure/invoices-table`, {
        params,
      }),
    );
  }

  /**
   * « Envoyer aux clients » (§ 14.5) : demande l'e-mail « Votre facture » de
   * toutes les factures retenues et non envoyées de la clôture, une fois par
   * intention (`Idempotency-Key`). 409 nommé quand rien n'est à envoyer.
   */
  async sendInvoiceNotices(
    legalEntityId: string,
    periodClosesAt: string,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${this.base}/${SEND_INVOICE_NOTICES_PATH}`,
        { legalEntityId, periodClosesAt } satisfies SendInvoiceNoticesPayload,
        intentOptions(intentKey),
      ),
    );
  }
}
