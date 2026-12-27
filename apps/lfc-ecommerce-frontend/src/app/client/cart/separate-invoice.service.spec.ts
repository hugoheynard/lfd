import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SEPARATE_INVOICE_CHOICE_ERRORS } from '@lfd/contracts';
import { WORKSPACE_HEADER } from '@lfd/contracts/workspace';
import { of } from 'rxjs';

import { AuthFacade } from '../../auth/auth.facade';
import {
  provideWorkspace,
  workspaceDouble,
  type WorkspaceDouble,
} from '../client-workspace.fixture';
import { TOMMEUSES } from '../mon-compte/account.fixture';
import { ClientSeparateInvoice, SEPARATE_INVOICE_NOT_ACCEPTED } from './separate-invoice.service';

const URL_OF = /\/me\/separate-invoice$/u;

/** Laisse filer le jeton (une promesse) jusqu'à la requête. */
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('ClientSeparateInvoice', () => {
  let separate: ClientSeparateInvoice;
  let http: HttpTestingController;
  let workspace: WorkspaceDouble;

  beforeEach(() => {
    localStorage.clear();
    workspace = workspaceDouble('cmp_1', [
      { ...TOMMEUSES, id: 'cmp_1' },
      { ...TOMMEUSES, id: 'cmp_2' },
    ]);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthFacade,
          useValue: { isAuthenticated: () => true, accessToken$: () => of('jeton-de-test') },
        },
        provideWorkspace(workspace),
      ],
    });
    separate = TestBed.inject(ClientSeparateInvoice);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  async function answer(accepted: boolean, space = 'cmp_1'): Promise<void> {
    await tick();
    const request = http.expectOne((r) => URL_OF.test(r.url));
    expect(request.request.headers.get(WORKSPACE_HEADER)).toBe(space);
    request.flush({ accepted });
    await tick();
  }

  async function read(accepted: boolean, space = 'cmp_1'): Promise<void> {
    separate.ensure();
    await answer(accepted, space);
  }

  function enter(space: string): void {
    workspace.current.set(space);
    TestBed.tick();
  }

  it('le code du refus est celui du contrat', () => {
    expect(SEPARATE_INVOICE_NOT_ACCEPTED).toBe(SEPARATE_INVOICE_CHOICE_ERRORS.notAccepted);
  });

  it('ne lit rien tant que le panier ne le demande pas', async () => {
    TestBed.tick();
    await tick();

    http.expectNone((r) => URL_OF.test(r.url));
    expect(separate.accepted()).toBe(false);
  });

  it('acceptée : la case paraît non cochée, et rien ne part sans elle', async () => {
    await read(true);

    expect(separate.accepted()).toBe(true);
    expect(separate.chosen()).toBe(false);
    expect(separate.payloadFor('cmp_1', 'account')).toEqual({});
  });

  it('cochée, elle part avec le compte, jamais avec la carte ni sans règlement dit', async () => {
    await read(true);
    separate.choose(true);

    expect(separate.payloadFor('cmp_1', 'account')).toEqual({ separateInvoice: true });
    expect(separate.payloadFor('cmp_1', 'card')).toEqual({});
    expect(separate.payloadFor('cmp_1', null)).toEqual({});
    expect(separate.payloadFor('cmp_2', 'account')).toEqual({});
  });

  it('refusée par le serveur : ni case, ni champ', async () => {
    await read(false);
    separate.choose(true);

    expect(separate.accepted()).toBe(false);
    expect(separate.chosen()).toBe(false);
    expect(separate.payloadFor('cmp_1', 'account')).toEqual({});
  });

  it.each([404, 503])('route en échec (%i) : la case ne paraît pas', async (status) => {
    separate.ensure();
    await tick();
    http.expectOne((r) => URL_OF.test(r.url)).flush('non', { status, statusText: 'Échec' });
    await tick();

    expect(separate.accepted()).toBe(false);
  });

  it('dans le même espace, une réponse lue ne se relit pas', async () => {
    await read(true);
    separate.ensure();
    await tick();

    http.expectNone((r) => URL_OF.test(r.url));
  });

  it('un aller-retour entre deux espaces vide le choix et relit la réponse', async () => {
    await read(true);
    separate.choose(true);

    enter('cmp_2');
    await read(true, 'cmp_2');
    expect(separate.chosen()).toBe(false);

    enter('cmp_1');
    expect(separate.accepted()).toBe(false);
    await read(false);

    expect(separate.accepted()).toBe(false);
    expect(separate.payloadFor('cmp_1', 'account')).toEqual({});
  });

  it('le choix ne s’écrit pas dans le navigateur', async () => {
    await read(true);
    const before = JSON.stringify(localStorage);
    separate.choose(true);
    TestBed.tick();

    expect(JSON.stringify(localStorage)).toBe(before);
  });

  it('la commande passée, la suivante repart sans facture à part', async () => {
    await read(true);
    separate.choose(true);

    separate.forget('cmp_1');

    expect(separate.chosen()).toBe(false);
    expect(separate.accepted()).toBe(true);
  });

  it('un refus à la passation décoche la case et relit la réponse', async () => {
    await read(true);
    separate.choose(true);

    separate.refused('cmp_1');
    expect(separate.chosen()).toBe(false);
    expect(separate.accepted()).toBe(false);
    await answer(false);

    expect(separate.accepted()).toBe(false);
  });
});
