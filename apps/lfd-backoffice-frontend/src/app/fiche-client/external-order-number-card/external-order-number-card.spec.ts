import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { ExternalOrderNumberScopePayload, ExternalOrderNumberScopeView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { choiceOf, ExternalOrderNumberCard, inheritOf } from './external-order-number-card';

const BLANK: ExternalOrderNumberScopeView = {
  companyId: 'cmp_hip',
  own: null,
  effective: false,
  sitesInherit: false,
  parentCompanyId: null,
  recordedBy: null,
  recordedAt: null,
  sites: [],
};

const PRINCIPAL: ExternalOrderNumberScopeView = {
  ...BLANK,
  own: true,
  effective: true,
  sitesInherit: true,
  recordedBy: { name: 'Camille Rousseau', role: 'commercial' },
  recordedAt: '2026-12-01T09:00:00.000Z',
  sites: [
    { siteId: 'cmp_a', name: 'Chalet A', inherits: true, override: null, effective: true },
    { siteId: 'cmp_b', name: 'Chalet B', inherits: false, override: false, effective: false },
  ],
};

const SITE: ExternalOrderNumberScopeView = {
  ...BLANK,
  companyId: 'cmp_b',
  own: false,
  effective: false,
  parentCompanyId: 'cmp_hip',
};

/** Le service doublé : les réglages par société, et ce qui part. */
class FakeCompanies {
  readonly sent: {
    readonly companyId: string;
    readonly payload: ExternalOrderNumberScopePayload;
  }[] = [];
  refusal: HttpErrorResponse | null = null;

  constructor(private readonly views: Readonly<Record<string, ExternalOrderNumberScopeView>>) {}

  externalOrderNumberScope(companyId: string): Promise<ExternalOrderNumberScopeView> {
    const view = this.views[companyId];
    return view === undefined ? Promise.reject(new Error('inconnue')) : Promise.resolve(view);
  }

  setExternalOrderNumberScope(
    companyId: string,
    payload: ExternalOrderNumberScopePayload,
  ): Promise<void> {
    this.sent.push({ companyId, payload });
    return this.refusal === null ? Promise.resolve() : Promise.reject(this.refusal);
  }
}

async function mount(
  companyId: string,
  api: FakeCompanies,
  canManage = true,
): Promise<ComponentFixture<ExternalOrderNumberCard>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ExternalOrderNumberCard],
    providers: [{ provide: AdminCompaniesService, useValue: api }],
  });
  const fixture = TestBed.createComponent(ExternalOrderNumberCard);
  fixture.componentRef.setInput('companyId', companyId);
  fixture.componentRef.setInput('canManage', canManage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<ExternalOrderNumberCard>): Promise<void> {
  for (let pass = 0; pass < 4; pass += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
}

const host = (fixture: ComponentFixture<ExternalOrderNumberCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

/** Les membres protégés de la carte, lus par leur nom. */
function card(fixture: ComponentFixture<ExternalOrderNumberCard>) {
  const component = fixture.componentInstance;
  return {
    own: component['own'],
    sitesInherit: component['sitesInherit'],
    siteChoice: component['siteChoice'],
    setSite: (siteId: string, choice: 'inherit' | 'yes' | 'no') => {
      component['setSite'](siteId, choice);
    },
    save: () => component['save'](),
  };
}

const saveButton = (fixture: ComponentFixture<ExternalOrderNumberCard>): HTMLButtonElement | null =>
  host(fixture).querySelector('[data-external-order-number-save]');

describe('ExternalOrderNumberCard', () => {
  it('une société seule : la première case seulement', async () => {
    const fixture = await mount('cmp_hip', new FakeCompanies({ cmp_hip: BLANK }));

    expect(host(fixture).querySelector('[data-external-order-number-own]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-sites-inherit]')).toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-sites]')).toBeNull();
    expect(saveButton(fixture)?.disabled).toBe(true);
  });

  it('une société seule : cocher envoie sa case, sans site', async () => {
    const api = new FakeCompanies({ cmp_hip: BLANK });
    const fixture = await mount('cmp_hip', api);

    card(fixture).own.set(true);
    await card(fixture).save();

    expect(api.sent).toEqual([
      { companyId: 'cmp_hip', payload: { own: true, sitesInherit: false, siteOverrides: [] } },
    ]);
  });

  it('un principal : ses deux cases, un choix par site, et qui a réglé', async () => {
    const fixture = await mount('cmp_hip', new FakeCompanies({ cmp_hip: PRINCIPAL }));

    expect(
      host(fixture).querySelector('[data-external-order-number-sites-inherit]'),
    ).not.toBeNull();
    expect(host(fixture).querySelectorAll('[data-external-order-number-site]')).toHaveLength(2);
    expect(
      host(fixture).querySelector('[data-external-order-number-recorded]')?.textContent,
    ).toContain('Camille Rousseau (commercial)');
  });

  it('un principal : seuls les sites changés partent, « comme le principal » en null', async () => {
    const api = new FakeCompanies({ cmp_hip: PRINCIPAL });
    const fixture = await mount('cmp_hip', api);

    card(fixture).setSite('cmp_b', 'inherit');
    await card(fixture).save();

    expect(api.sent).toEqual([
      {
        companyId: 'cmp_hip',
        payload: {
          own: true,
          sitesInherit: true,
          siteOverrides: [{ siteId: 'cmp_b', enabled: null }],
        },
      },
    ]);
  });

  it('un site : oui ou non se pose sur le site lui-même', async () => {
    const api = new FakeCompanies({ cmp_b: SITE, cmp_hip: PRINCIPAL });
    const fixture = await mount('cmp_b', api);

    expect(host(fixture).querySelector('[data-external-order-number-site-choice]')).not.toBeNull();
    expect(host(fixture).querySelector('[data-external-order-number-own]')).toBeNull();

    card(fixture).siteChoice.set('yes');
    await card(fixture).save();

    expect(api.sent).toEqual([
      { companyId: 'cmp_b', payload: { own: true, sitesInherit: false, siteOverrides: [] } },
    ]);
  });

  it('un site : « comme le principal » passe par le principal, renvoyé tel quel', async () => {
    const api = new FakeCompanies({ cmp_b: SITE, cmp_hip: PRINCIPAL });
    const fixture = await mount('cmp_b', api);

    card(fixture).siteChoice.set('inherit');
    await card(fixture).save();

    expect(api.sent).toEqual([
      {
        companyId: 'cmp_hip',
        payload: {
          own: true,
          sitesInherit: true,
          siteOverrides: [{ siteId: 'cmp_b', enabled: null }],
        },
      },
    ]);
  });

  it('un site dont le principal est illisible : « comme le principal » n’envoie rien et le dit', async () => {
    const api = new FakeCompanies({ cmp_b: SITE });
    const fixture = await mount('cmp_b', api);

    card(fixture).siteChoice.set('inherit');
    await card(fixture).save();
    await settle(fixture);

    expect(api.sent).toEqual([]);
    expect(host(fixture).querySelector('[data-external-order-number-refusal]')).not.toBeNull();
  });

  it('un refus du serveur reste à l’écran, avec ses mots', async () => {
    const api = new FakeCompanies({ cmp_hip: PRINCIPAL });
    api.refusal = new HttpErrorResponse({
      status: 409,
      error: { code: 'external_order_number.foreign_site', message: 'Un des sites cochés…' },
    });
    const fixture = await mount('cmp_hip', api);

    card(fixture).sitesInherit.set(false);
    await card(fixture).save();
    await settle(fixture);

    expect(
      host(fixture).querySelector('[data-external-order-number-refusal]')?.textContent,
    ).toContain('Un des sites cochés');
  });

  it('sans le droit d’écrire : rien à enregistrer', async () => {
    const fixture = await mount('cmp_hip', new FakeCompanies({ cmp_hip: PRINCIPAL }), false);

    expect(saveButton(fixture)).toBeNull();
  });

  it('le réglage illisible : l’erreur, et « Réessayer »', async () => {
    const fixture = await mount('cmp_x', new FakeCompanies({}));

    expect(host(fixture).querySelector('fold-empty-state')).not.toBeNull();
  });
});

describe('choiceOf / inheritOf', () => {
  it('une dérogation se lit oui, non, ou comme le principal', () => {
    expect([choiceOf(null), choiceOf(true), choiceOf(false)]).toEqual(['inherit', 'yes', 'no']);
  });

  it('un principal sans valeur propre part décoché', () => {
    expect(inheritOf({ ...PRINCIPAL, own: null }, 'cmp_b')).toEqual({
      own: false,
      sitesInherit: true,
      siteOverrides: [{ siteId: 'cmp_b', enabled: null }],
    });
  });
});
