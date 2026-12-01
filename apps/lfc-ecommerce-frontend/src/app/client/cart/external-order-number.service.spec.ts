import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WORKSPACE_HEADER } from '@lfd/contracts/workspace';
import { of } from 'rxjs';

import { AuthFacade } from '../../auth/auth.facade';
import { provideWorkspace, workspaceDouble } from '../client-workspace.fixture';
import { TOMMEUSES } from '../mon-compte/account.fixture';
import { ClientExternalOrderNumber } from './external-order-number.service';

const URL_OF = /\/me\/external-order-number$/u;

/** Laisse filer le jeton (une promesse) jusqu'à la requête. */
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('ClientExternalOrderNumber', () => {
  let reference: ClientExternalOrderNumber;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthFacade,
          useValue: { isAuthenticated: () => true, accessToken$: () => of('jeton-de-test') },
        },
        provideWorkspace(workspaceDouble('cmp_1', [{ ...TOMMEUSES, id: 'cmp_1' }])),
      ],
    });
    reference = TestBed.inject(ClientExternalOrderNumber);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  async function read(accepted: boolean): Promise<void> {
    reference.ensure();
    await tick();
    const request = http.expectOne((r) => URL_OF.test(r.url));
    expect(request.request.headers.get(WORKSPACE_HEADER)).toBe('cmp_1');
    request.flush({ accepted });
    await tick();
  }

  it('rien ne part tant que le réglage n’est pas lu', () => {
    reference.set('PO-2026-0778');

    expect(reference.accepted()).toBe(false);
    expect(reference.payloadFor('cmp_1')).toEqual({});
  });

  it('une société qui n’en donne pas : le champ ne paraît pas, rien ne part', async () => {
    await read(false);
    reference.set('PO-2026-0778');

    expect(reference.accepted()).toBe(false);
    expect(reference.payloadFor('cmp_1')).toEqual({});
  });

  it('une société qui en donne : la référence rognée part', async () => {
    await read(true);
    reference.set('  PO-2026-0778 ');

    expect(reference.accepted()).toBe(true);
    expect(reference.payloadFor('cmp_1')).toEqual({ externalOrderNumber: 'PO-2026-0778' });
  });

  it('un champ vide ne part pas : la référence est facultative', async () => {
    await read(true);
    reference.set('   ');

    expect(reference.payloadFor('cmp_1')).toEqual({});
  });

  it('la saisie d’un espace ne part pas avec la commande d’un autre', async () => {
    await read(true);
    reference.set('PO-1');

    expect(reference.payloadFor('cmp_2')).toEqual({});
  });

  it('plus de 50 caractères : trop longue', async () => {
    await read(true);
    reference.set('x'.repeat(51));

    expect(reference.tooLong()).toBe(true);
    reference.set('x'.repeat(50));
    expect(reference.tooLong()).toBe(false);
  });

  it('la commande passée, la suivante repart sans référence', async () => {
    await read(true);
    reference.set('PO-1');

    reference.forget('cmp_1');

    expect(reference.value()).toBe('');
    expect(reference.payloadFor('cmp_1')).toEqual({});
  });

  it('une lecture en échec : le champ ne paraît pas', async () => {
    reference.ensure();
    await tick();
    http
      .expectOne((r) => URL_OF.test(r.url))
      .flush('panne', { status: 503, statusText: 'Service Unavailable' });
    await tick();

    expect(reference.accepted()).toBe(false);
  });

  it('un réglage déjà lu ne se relit pas', async () => {
    await read(true);

    reference.ensure();
    await tick();

    http.expectNone((r) => URL_OF.test(r.url));
  });
});
