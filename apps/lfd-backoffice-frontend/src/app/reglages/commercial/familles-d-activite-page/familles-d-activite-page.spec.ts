import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  ActivityFamiliesView,
  ReplaceActivityFamiliesPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ActivityFamiliesService } from '../../../commercial/activity-families/activity-families.service';
import { FamillesDActivitePage } from './familles-d-activite-page';

const VIEW: ActivityFamiliesView = {
  families: [
    { id: 'f-resto', label: 'Restauration', prefixes: ['561'] },
    { id: 'f-hotel', label: 'Hôtellerie', prefixes: ['551', '552'] },
  ],
};

class FakeApi {
  readonly sent: ReplaceActivityFamiliesPayload[] = [];
  refusal: string | null = null;
  failingList = false;

  list(): Promise<ActivityFamiliesView> {
    return this.failingList ? Promise.reject(new Error('panne')) : Promise.resolve(VIEW);
  }

  replace(payload: ReplaceActivityFamiliesPayload): Promise<ActivityFamiliesView> {
    this.sent.push(payload);
    if (this.refusal !== null) {
      return Promise.reject(
        new HttpErrorResponse({
          status: 400,
          error: { code: 'x', message: this.refusal, requestId: 'r' },
        }),
      );
    }
    return Promise.resolve({
      families: payload.families.map((family, index) => ({
        id: family.id ?? `f-new-${String(index)}`,
        label: family.label,
        prefixes: family.prefixes,
      })),
    });
  }
}

async function mount(
  api: FakeApi,
  permissions: readonly StaffPermission[] = ['b2b_growth:read', 'b2b_growth:write'],
): Promise<ComponentFixture<FamillesDActivitePage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [FamillesDActivitePage],
    providers: [
      provideRouter([]),
      { provide: ActivityFamiliesService, useValue: api },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(FamillesDActivitePage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<FamillesDActivitePage>): Promise<void> {
  for (let tick = 0; tick < 3; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  fixture.detectChanges();
}

function host(fixture: ComponentFixture<FamillesDActivitePage>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function families(fixture: ComponentFixture<FamillesDActivitePage>): HTMLElement[] {
  return [...host(fixture).querySelectorAll<HTMLElement>('[data-family]')];
}

function labels(fixture: ComponentFixture<FamillesDActivitePage>): string[] {
  return families(fixture).map(
    (row) => row.querySelector<HTMLInputElement>('.family-label input')?.value ?? '',
  );
}

function click(scope: ParentNode, selector: string): void {
  const target = scope.querySelector<HTMLElement>(selector);
  const button = target?.tagName === 'BUTTON' ? target : target?.querySelector('button');
  if (!button) {
    throw new Error(`introuvable : ${selector}`);
  }
  button.click();
}

function type(scope: ParentNode, selector: string, value: string): void {
  const input = scope.querySelector<HTMLInputElement>(`${selector} input`);
  if (!input) {
    throw new Error(`introuvable : ${selector}`);
  }
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('FamillesDActivitePage', () => {
  it('montre les familles dans leur ordre, avec leurs débuts de code', async () => {
    const fixture = await mount(new FakeApi());
    expect(labels(fixture)).toEqual(['Restauration', 'Hôtellerie']);
    expect(families(fixture)[1]?.querySelectorAll('[data-prefix]').length).toBe(2);
  });

  it('dit la panne de chargement au lieu d’une liste vide', async () => {
    const api = new FakeApi();
    api.failingList = true;
    const fixture = await mount(api);
    expect(host(fixture).textContent).toContain('Impossible de charger les familles d’activité');
    expect(families(fixture)).toHaveLength(0);
  });

  it('ajoute une famille et lui donne un nom et un code', async () => {
    const api = new FakeApi();
    const fixture = await mount(api);
    click(host(fixture), '[data-add]');
    await settle(fixture);
    const row = families(fixture)[2];
    if (!row) throw new Error('famille absente');
    type(row, '.family-label', 'Boulangerie');
    type(row, '[data-prefix-input]', '10.71');
    click(row, '[data-prefix-add]');
    await settle(fixture);
    click(host(fixture), '[data-save]');
    await settle(fixture);
    expect(api.sent[0]?.families[2]).toEqual({ label: 'Boulangerie', prefixes: ['10.71'] });
    expect(host(fixture).querySelector('[data-saved]')).not.toBeNull();
  });

  it('réordonne : monter échange avec la voisine, et l’ordre part au serveur', async () => {
    const api = new FakeApi();
    const fixture = await mount(api);
    const second = families(fixture)[1];
    if (!second) throw new Error('famille absente');
    click(second, '[data-up]');
    await settle(fixture);
    expect(labels(fixture)).toEqual(['Hôtellerie', 'Restauration']);
    click(host(fixture), '[data-save]');
    await settle(fixture);
    expect(api.sent[0]?.families.map((family) => family.id)).toEqual(['f-hotel', 'f-resto']);
  });

  it('retire une famille et un début de code', async () => {
    const api = new FakeApi();
    const fixture = await mount(api);
    const first = families(fixture)[0];
    if (!first) throw new Error('famille absente');
    click(first, '[data-remove]');
    await settle(fixture);
    const hotel = families(fixture)[0];
    if (!hotel) throw new Error('famille absente');
    click(hotel, '[data-prefix]');
    await settle(fixture);
    click(host(fixture), '[data-save]');
    await settle(fixture);
    expect(api.sent[0]).toEqual({
      families: [{ id: 'f-hotel', label: 'Hôtellerie', prefixes: ['552'] }],
    });
  });

  it('affiche le refus du serveur tel quel et garde la saisie', async () => {
    const api = new FakeApi();
    api.refusal = 'Le code « 561 » est déjà dans la famille « Restauration ».';
    const fixture = await mount(api);
    click(host(fixture), '[data-save]');
    await settle(fixture);
    expect(host(fixture).querySelector('[data-refusal]')?.textContent).toContain(
      'Le code « 561 » est déjà dans la famille « Restauration ».',
    );
    expect(labels(fixture)).toEqual(['Restauration', 'Hôtellerie']);
  });

  it('se lit sans rien modifier sans le droit d’écriture', async () => {
    const fixture = await mount(new FakeApi(), ['b2b_growth:read']);
    expect(host(fixture).querySelector('[data-save]')).toBeNull();
    expect(host(fixture).querySelector('[data-remove]')).toBeNull();
  });
});
