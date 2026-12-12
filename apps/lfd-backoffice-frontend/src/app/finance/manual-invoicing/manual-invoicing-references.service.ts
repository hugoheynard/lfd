import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  AccountingActivitiesView,
  AddActivityAccountPayload,
  CreateAccountingActivityPayload,
  CreateManualInvoiceArticlePayload,
  ManualInvoiceArticlesView,
  ManualInvoicingCreatedView,
  ManualInvoiceSettingsPayload,
  ManualInvoiceSettingsView,
  ReviseManualInvoiceArticlePayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const BASE = `${B2B_API_BASE}/admin/accounting`;

/**
 * **Le référentiel de la facture libre** (`plan-facture-libre.md`, § 2.8,
 * § 2.12 septies) : les activités et leurs comptes datés (`company_finance`),
 * les articles (`manual_invoices`), les réglages d'une entité
 * (`company_finance`). Transport pur.
 */
@Injectable({ providedIn: 'root' })
export class ManualInvoicingReferencesService {
  private readonly http = inject(HttpClient);

  async activities(): Promise<AccountingActivitiesView> {
    return firstValueFrom(this.http.get<AccountingActivitiesView>(`${BASE}/activities`));
  }

  async createActivity(payload: CreateAccountingActivityPayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<ManualInvoicingCreatedView>(
        `${BASE}/activities`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Une version datée du compte d'un taux ; une date passée est refusée par le serveur. */
  async addAccount(
    activityId: string,
    payload: AddActivityAccountPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${BASE}/activities/${encodeURIComponent(activityId)}/accounts`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Les articles proposés ; `withArchived` montre aussi les archivés. */
  async articles(withArchived: boolean): Promise<ManualInvoiceArticlesView> {
    return firstValueFrom(
      this.http.get<ManualInvoiceArticlesView>(`${BASE}/manual-invoice-articles`, {
        params: withArchived ? { archived: 'true' } : {},
      }),
    );
  }

  async createArticle(
    payload: CreateManualInvoiceArticlePayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<ManualInvoicingCreatedView>(
        `${BASE}/manual-invoice-articles`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async reviseArticle(
    articleId: string,
    payload: ReviseManualInvoiceArticlePayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${BASE}/manual-invoice-articles/${encodeURIComponent(articleId)}`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async archiveArticle(articleId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${BASE}/manual-invoice-articles/${encodeURIComponent(articleId)}/archive`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  async restoreArticle(articleId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${BASE}/manual-invoice-articles/${encodeURIComponent(articleId)}/restore`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  async settings(legalEntityId: string): Promise<ManualInvoiceSettingsView> {
    return firstValueFrom(
      this.http.get<ManualInvoiceSettingsView>(
        `${BASE}/manual-invoice-settings/${encodeURIComponent(legalEntityId)}`,
      ),
    );
  }

  /** Pose les réglages ; reposés à l'identique, le serveur n'écrit rien. */
  async saveSettings(legalEntityId: string, payload: ManualInvoiceSettingsPayload): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(
        `${BASE}/manual-invoice-settings/${encodeURIComponent(legalEntityId)}`,
        payload,
      ),
    );
  }
}
