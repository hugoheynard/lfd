import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { provideRecognised } from '../../client-orders.fixture';
import { provideWorkspace, workspaceDouble } from '../../client-workspace.fixture';
import { TOMMEUSES } from '../../mon-compte/account.fixture';
import { FR } from '../../copy/fr';
import { NotifyService } from '../../../notify.service';
import { HistoryTable } from '../history-table/history-table';
import { ROWS } from '../order-rows.fixture';
import { ClientOrderHistory } from '../client-order-history.service';
import { CommandesPage } from './commandes-page';

/** Laisse passer le jeton, la réponse, puis le téléchargement. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('CommandesPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Régression : la liste, gardée par un service de l'application, n'était
   * relue qu'à l'arrivée dans un espace. Revenir d'une modification ou d'une
   * passation montrait la commande d'avant jusqu'au rechargement (2026-11-10).
   */
  it('relit la liste des commandes à chaque ouverture de la page', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideRecognised(),
        provideWorkspace(workspaceDouble(TOMMEUSES.id, [TOMMEUSES])),
      ],
    });
    const history = TestBed.inject(ClientOrderHistory);
    const reload = vi.spyOn(history, 'reload');

    TestBed.runInInjectionContext(() => new CommandesPage());
    TestBed.runInInjectionContext(() => new CommandesPage());

    expect(reload).toHaveBeenCalledTimes(2);
  });

  /** La page montée, et la table qui lui demande le reçu de la première commande. */
  async function askReceipt() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideRecognised(),
        provideWorkspace(workspaceDouble(TOMMEUSES.id, [TOMMEUSES])),
      ],
    });
    const error = vi.spyOn(TestBed.inject(NotifyService), 'error').mockReturnValue(undefined);
    const fixture = TestBed.createComponent(CommandesPage);
    fixture.detectChanges();
    const order = ROWS[0]!;
    fixture.debugElement
      .query(By.directive(HistoryTable))
      .injector.get(HistoryTable)
      .receiptRequested.emit(order);
    await settled();
    const request = TestBed.inject(HttpTestingController).expectOne((candidate) =>
      candidate.url.endsWith(`/orders/${order.id}/recu.pdf`),
    );
    return { order, request, error };
  }

  it('télécharge le reçu sous le nom que l’API lui donne', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recu');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    const { order, request, error } = await askReceipt();
    expect(request.request.responseType).toBe('blob');
    expect(request.request.headers.get('Authorization')).toMatch(/^Bearer /u);
    request.flush(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));
    await settled();

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(new RegExp(`^LFC-${order.reference}-.*-recu\\.pdf$`, 'u'));
    expect(error).not.toHaveBeenCalled();
  });

  it('dit que le reçu n’est pas venu', async () => {
    const { request, error } = await askReceipt();
    request.flush(new Blob(['{}']), { status: 404, statusText: 'Not Found' });
    await settled();
    expect(error).toHaveBeenCalledWith(FR.orders.receiptFailed);
  });
});
