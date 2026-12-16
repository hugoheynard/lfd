import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import type { AutoInvoicingView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { PermissionsStore } from '../../../auth/permissions.store';
import { AutoInvoicingService } from '../auto-invoicing.service';
import { AutoInvoicingPage, parisMoment } from './auto-invoicing-page';

/**
 * **Réglages › Comptabilité › Facturation automatique** : une carte par
 * entité, la bascule sous `b2b_accounting:write`, par intention, et la
 * confirmation d'allumage qui dit la vraie date de la prochaine émission.
 */

// 22h55 UTC en hiver = 23h55 à Paris. Une date comparée à rien d'autre
// qu'à son propre formatage : l'horloge n'y entre pas.
const NEXT = '2026-12-30T22:55:00.000Z';
const SINCE = '2026-12-01T10:00:00.000Z';

const VIEW: AutoInvoicingView = {
  entities: [
    {
      legalEntityId: 'le_off',
      name: 'La Folie Coffee SAS',
      autoInvoicingSince: null,
      nextInvoicingAt: NEXT,
    },
    {
      legalEntityId: 'le_on',
      name: 'Le Fournil SARL',
      autoInvoicingSince: SINCE,
      nextInvoicingAt: NEXT,
    },
  ],
};

class FakeApi {
  readonly puts: { id: string; enabled: boolean; key: string }[] = [];
  reads = 0;
  refusal: unknown = null;

  constructor(private current: AutoInvoicingView | Error) {}

  read(): Promise<AutoInvoicingView> {
    this.reads += 1;
    return this.current instanceof Error
      ? Promise.reject(this.current)
      : Promise.resolve(this.current);
  }

  setEnabled(id: string, enabled: boolean, key: string): Promise<void> {
    this.puts.push({ id, enabled, key });
    if (this.refusal !== null) return Promise.reject(this.refusal);
    if (!(this.current instanceof Error)) {
      this.current = {
        entities: this.current.entities.map((e) =>
          e.legalEntityId === id ? { ...e, autoInvoicingSince: enabled ? SINCE : null } : e,
        ),
      };
    }
    return Promise.resolve();
  }
}

const ALL: readonly StaffPermission[] = ['b2b_accounting:read', 'b2b_accounting:write'];

async function mount(
  api: FakeApi,
  permissions = ALL,
): Promise<ComponentFixture<AutoInvoicingPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [AutoInvoicingPage],
    providers: [
      { provide: AutoInvoicingService, useValue: api },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          pointageHold: () => Promise.resolve({ holds: false, enabledFrom: null }),
          adjustmentFourEyes: () => Promise.resolve({ enabled: true }),
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(AutoInvoicingPage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<AutoInvoicingPage>): Promise<void> {
  for (let tick = 0; tick < 4; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  fixture.detectChanges();
}

const host = (f: ComponentFixture<AutoInvoicingPage>): HTMLElement =>
  f.nativeElement as HTMLElement;
const text = (f: ComponentFixture<AutoInvoicingPage>): string => host(f).textContent ?? '';

function card(f: ComponentFixture<AutoInvoicingPage>, id: string): HTMLElement {
  const found = host(f).querySelector<HTMLElement>(`[data-auto-invoicing="${id}"]`);
  if (found === null) throw new Error(`Pas de carte pour ${id}.`);
  return found;
}

function button(scope: HTMLElement, label: string): HTMLButtonElement {
  const found = [...scope.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  if (found === undefined) throw new Error(`Pas de bouton « ${label} ».`);
  return found;
}

describe('parisMoment', () => {
  it('dit le jour et l’heure de Paris', () => {
    expect(parisMoment(NEXT)).toBe('le mercredi 30 décembre 2026 à 23h55');
  });
});

describe('AutoInvoicingPage — Réglages › Comptabilité', () => {
  it('montre une carte par entité, son état et sa prochaine émission', async () => {
    const f = await mount(new FakeApi(VIEW));
    expect(card(f, 'le_off').textContent).toContain('La Folie Coffee SAS');
    expect(card(f, 'le_off').textContent).toContain('Éteinte');
    expect(card(f, 'le_on').textContent).toContain(
      'Allumée depuis le mardi 1 décembre 2026 à 11h00',
    );
    expect(card(f, 'le_on').textContent).toContain('le mercredi 30 décembre 2026 à 23h55');
    expect(card(f, 'le_on').textContent).toContain(
      'les factures de la période s’émettent toutes seules',
    );
  });

  it('dit l’échec de chargement par fold, sans carte', async () => {
    const f = await mount(new FakeApi(new Error('réseau')));
    expect(host(f).querySelector('fold-empty-state[tone="alert"]')).not.toBeNull();
    expect(host(f).querySelector('[data-auto-invoicing]')).toBeNull();
  });

  it('dit le vide quand aucune entité n’est en service', async () => {
    const f = await mount(new FakeApi({ entities: [] }));
    expect(text(f)).toContain('Aucune entité émettrice en service');
  });

  it('masque Activer et Désactiver sans b2b_accounting:write', async () => {
    const f = await mount(new FakeApi(VIEW), ['b2b_accounting:read']);
    expect(host(f).querySelector('[data-auto-invoicing-enable]')).toBeNull();
    expect(host(f).querySelector('[data-auto-invoicing-disable]')).toBeNull();
  });

  it('demande confirmation avant d’activer, avec la vraie date, puis bascule et relit', async () => {
    const api = new FakeApi(VIEW);
    const f = await mount(api);
    const off = card(f, 'le_off');

    button(off, 'Activer').click();
    await settle(f);
    expect(api.puts).toEqual([]);
    expect(off.textContent).toContain(
      'à partir de la prochaine (le mercredi 30 décembre 2026 à 23h55)',
    );
    expect(off.textContent).toContain('seuls les payeurs restants le seront');

    const readsBefore = api.reads;
    const confirm = [...off.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === 'Activer',
    );
    confirm[confirm.length - 1]?.click();
    await settle(f);

    expect(api.puts).toHaveLength(1);
    expect(api.puts[0]).toMatchObject({ id: 'le_off', enabled: true });
    expect(api.puts[0]?.key).toMatch(/\S+/);
    expect(api.reads).toBe(readsBefore + 1);
    expect(card(f, 'le_off').textContent).toContain('Allumée depuis');
  });

  it('désactive d’un clic, sous la clé d’une intention', async () => {
    const api = new FakeApi(VIEW);
    const f = await mount(api);
    button(card(f, 'le_on'), 'Désactiver').click();
    await settle(f);
    expect(api.puts).toEqual([{ id: 'le_on', enabled: false, key: expect.any(String) as string }]);
    expect(card(f, 'le_on').textContent).toContain('Éteinte');
  });

  it('rejoue la MÊME clé après un échec, une neuve après un succès', async () => {
    const api = new FakeApi(VIEW);
    api.refusal = new HttpErrorResponse({ status: 503 });
    const f = await mount(api);
    button(card(f, 'le_on'), 'Désactiver').click();
    await settle(f);
    button(card(f, 'le_on'), 'Désactiver').click();
    await settle(f);
    api.refusal = null;
    button(card(f, 'le_on'), 'Désactiver').click();
    await settle(f);
    const [first, second, third] = api.puts.map((put) => put.key);
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('affiche le refus 409 tel que le serveur l’a rédigé, sans perdre la liste', async () => {
    const api = new FakeApi(VIEW);
    const message =
      'Le réglage de La Folie Coffee SAS vient d’être changé par quelqu’un d’autre. Rechargez la page.';
    api.refusal = new HttpErrorResponse({
      status: 409,
      error: { code: 'auto_invoicing.changed_concurrently', message },
    });
    const f = await mount(api);
    button(card(f, 'le_on'), 'Désactiver').click();
    await settle(f);
    expect(host(f).querySelector('[data-auto-invoicing-error]')?.textContent).toContain(message);
    expect(card(f, 'le_on').textContent).toContain('Allumée depuis');
  });
});
