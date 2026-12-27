import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  SEPARATE_INVOICE_CHOICE_ERRORS,
  type SeparateInvoiceChoiceView,
  type SetSeparateInvoiceChoicePayload,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { SeparateInvoiceChoiceCard } from './separate-invoice-choice-card';

const CLOSED: SeparateInvoiceChoiceView = {
  companyId: 'cmp_hip',
  enabled: false,
  payer: null,
  inHouse: false,
  recordedBy: null,
  recordedAt: null,
};

const OPEN: SeparateInvoiceChoiceView = {
  ...CLOSED,
  enabled: true,
  recordedBy: { name: 'Camille Rousseau', role: 'commercial' },
  // 23 h 30 UTC : déjà le lendemain à Paris.
  recordedAt: '2026-12-01T23:30:00.000Z',
};

const PAID_BY_PRINCIPAL: SeparateInvoiceChoiceView = {
  ...CLOSED,
  payer: { companyId: 'cmp_holding', name: 'Groupe Hip' },
};

/** Le service doublé : il garde le réglage posé, comme le serveur. */
class FakeCompanies implements Pick<
  AdminCompaniesService,
  'separateInvoiceChoice' | 'setSeparateInvoiceChoice'
> {
  readonly sent: SetSeparateInvoiceChoicePayload[] = [];
  refusal: HttpErrorResponse | null = null;
  readable = true;

  constructor(public view: SeparateInvoiceChoiceView) {}

  separateInvoiceChoice(): Promise<SeparateInvoiceChoiceView> {
    return this.readable ? Promise.resolve(this.view) : Promise.reject(new Error('illisible'));
  }

  setSeparateInvoiceChoice(
    _companyId: string,
    payload: SetSeparateInvoiceChoicePayload,
  ): Promise<void> {
    this.sent.push(payload);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.view = { ...this.view, enabled: payload.enabled };
    return Promise.resolve();
  }
}

type Fixture = ComponentFixture<SeparateInvoiceChoiceCard>;

async function settle(fixture: Fixture): Promise<void> {
  for (let pass = 0; pass < 4; pass += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

async function mount(api: FakeCompanies, canManage = true): Promise<Fixture> {
  TestBed.configureTestingModule({
    imports: [SeparateInvoiceChoiceCard],
    providers: [provideRouter([]), { provide: AdminCompaniesService, useValue: api }],
  });
  const fixture = TestBed.createComponent(SeparateInvoiceChoiceCard);
  fixture.componentRef.setInput('companyId', 'cmp_hip');
  fixture.componentRef.setInput('canManage', canManage);
  await settle(fixture);
  return fixture;
}

const part = <T extends HTMLElement>(fixture: Fixture, name: string): T | null =>
  (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-separate-invoice-choice-${name}]`);

const button = (fixture: Fixture): HTMLButtonElement | null =>
  part<HTMLButtonElement>(fixture, 'toggle');

async function click(fixture: Fixture): Promise<void> {
  button(fixture)?.click();
  await settle(fixture);
}

describe('SeparateInvoiceChoiceCard', () => {
  it('fermé : l’ouvrir l’envoie, puis relit', async () => {
    const api = new FakeCompanies(CLOSED);
    const fixture = await mount(api);

    expect(part(fixture, 'state')?.textContent).toContain('Fermé');
    expect(part(fixture, 'recorded')).toBeNull();
    expect(button(fixture)?.textContent).toContain('Ouvrir ce choix');
    await click(fixture);

    expect(api.sent).toEqual([{ enabled: true }]);
    expect(part(fixture, 'state')?.textContent).toContain('Ouvert');
    expect(button(fixture)?.textContent).toContain('Fermer ce choix');
  });

  it('ouvert : qui l’a réglé, quel jour à Paris, et le geste pour fermer', async () => {
    const api = new FakeCompanies(OPEN);
    const fixture = await mount(api);

    expect(part(fixture, 'recorded')?.textContent).toBe(
      'Réglé le 02/12/2026 par Camille Rousseau (commercial).',
    );
    await click(fixture);

    expect(api.sent).toEqual([{ enabled: false }]);
  });

  it('payé par son principal : un lien vers sa fiche, aucune ouverture', async () => {
    const fixture = await mount(new FakeCompanies(PAID_BY_PRINCIPAL));

    const payer = part(fixture, 'payer');
    expect(payer?.textContent).toContain('Groupe Hip paie les factures de ce client');
    expect(payer?.querySelector('a')?.getAttribute('href')).toBe(
      '/comptes-clients/cmp_holding/informations?onglet=facturation-paiement',
    );
    expect(button(fixture)).toBeNull();
  });

  it('payé par son principal, resté ouvert : seule la fermeture, puis plus rien', async () => {
    const api = new FakeCompanies({ ...PAID_BY_PRINCIPAL, enabled: true });
    const fixture = await mount(api);

    expect(part(fixture, 'state')?.textContent).toContain('resté ouvert');
    expect(button(fixture)?.textContent).toContain('Fermer ce choix');
    await click(fixture);

    expect(api.sent).toEqual([{ enabled: false }]);
    expect(button(fixture)).toBeNull();
  });

  it('un de nos restaurants : la carte dit pourquoi, sans ouverture', async () => {
    const fixture = await mount(new FakeCompanies({ ...CLOSED, inHouse: true }));

    expect(part(fixture, 'in-house')?.textContent).toContain('un de nos restaurants');
    expect(part(fixture, 'state')).toBeNull();
    expect(button(fixture)).toBeNull();
  });

  it('un de nos restaurants, resté ouvert : seule la fermeture', async () => {
    const api = new FakeCompanies({ ...OPEN, inHouse: true });
    const fixture = await mount(api);

    expect(part(fixture, 'state')?.textContent).toContain('sans effet');
    await click(fixture);

    expect(api.sent).toEqual([{ enabled: false }]);
    expect(button(fixture)).toBeNull();
  });

  it('un refus reste à l’écran avec ses mots, et la fiche est relue', async () => {
    const api = new FakeCompanies(CLOSED);
    const fixture = await mount(api);
    api.refusal = new HttpErrorResponse({
      status: 409,
      error: {
        code: SEPARATE_INVOICE_CHOICE_ERRORS.paidByPrincipal,
        message: 'Groupe Hip paie les factures de ce client.',
      },
    });
    api.view = PAID_BY_PRINCIPAL;
    await click(fixture);

    expect(part(fixture, 'refusal')?.textContent).toContain('Groupe Hip paie les factures');
    expect(part(fixture, 'payer')).not.toBeNull();
    expect(button(fixture)).toBeNull();
  });

  it('sans le droit d’écrire : l’état se lit, sans geste', async () => {
    const fixture = await mount(new FakeCompanies(OPEN), false);

    expect(part(fixture, 'state')?.textContent).toContain('Ouvert');
    expect(button(fixture)).toBeNull();
  });

  it('réglage illisible : l’erreur est dite, sans geste, et « Réessayer » relit', async () => {
    const api = new FakeCompanies(CLOSED);
    api.readable = false;
    const fixture = await mount(api);
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('fold-empty-state')?.textContent).toContain('Impossible de lire');
    expect(button(fixture)).toBeNull();

    api.readable = true;
    host.querySelector<HTMLButtonElement>('fold-empty-state button')?.click();
    await settle(fixture);
    expect(button(fixture)).not.toBeNull();
  });
});
