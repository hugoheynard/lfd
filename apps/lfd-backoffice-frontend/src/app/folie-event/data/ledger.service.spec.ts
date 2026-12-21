import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../api/api-config';
import { INTENT_KEY_HEADER } from '../../shared/gesture-intents';
import { ledgerEntity, ledgerSettings } from '../__tests__/fixtures';
import { LedgerService } from './ledger.service';

const ROUTE = `${B2B_API_BASE}/folie-event/admin/ledger`;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(LedgerService), http: TestBed.inject(HttpTestingController) };
}

describe('LedgerService', () => {
  it('lit les sociétés, les réglages ou leur absence, et les sociétés clientes', async () => {
    const { api, http } = setup();
    const entities = api.entities();
    http.expectOne({ method: 'GET', url: `${ROUTE}/exports` }).flush([ledgerEntity('le_1')]);
    expect(await entities).toHaveLength(1);

    const settings = api.settings('le_1');
    http
      .expectOne({ method: 'GET', url: `${ROUTE}/settings/le_1` })
      .flush({ legalEntityId: 'le_1', settings: null });
    expect(await settings).toBeNull();

    const accounts = api.businessAccounts('le_1');
    http
      .expectOne({ method: 'GET', url: `${ROUTE}/business-accounts?legalEntityId=le_1` })
      .flush([]);
    expect(await accounts).toEqual([]);
    http.verify();
  });

  it('pose les réglages, et ouvre un compte par SIREN', async () => {
    const { api, http } = setup();
    const { journalLocked: _locked, updatedAt: _at, ...payload } = ledgerSettings();
    const saved = api.setSettings('le_1', payload);
    const put = http.expectOne({ method: 'PUT', url: `${ROUTE}/settings/le_1` });
    expect(put.request.body).toEqual(payload);
    put.flush(null);
    await saved;

    const opened = api.openBusinessAccount('le_1', '552100554', { code: 'CLUB' });
    const open = http.expectOne({
      method: 'PUT',
      url: `${ROUTE}/business-accounts/le_1/552100554`,
    });
    expect(open.request.body).toEqual({ code: 'CLUB' });
    open.flush(null);
    await opened;
  });

  it('génère sous la clé d’intention, et rend l’identifiant ; le fichier est un Blob', async () => {
    const { api, http } = setup();
    const generated = api.generate('le_1', 'cle-1');
    const post = http.expectOne({ method: 'POST', url: `${ROUTE}/exports` });
    expect(post.request.headers.get(INTENT_KEY_HEADER)).toBe('cle-1');
    expect(post.request.body).toEqual({ legalEntityId: 'le_1' });
    post.flush({ id: 'ex_1' });
    expect(await generated).toBe('ex_1');

    const file = api.file('ex_1');
    const get = http.expectOne({ method: 'GET', url: `${ROUTE}/exports/ex_1/file` });
    expect(get.request.responseType).toBe('blob');
    get.flush(new Blob(['x']));
    expect(await file).toBeInstanceOf(Blob);
  });
});
