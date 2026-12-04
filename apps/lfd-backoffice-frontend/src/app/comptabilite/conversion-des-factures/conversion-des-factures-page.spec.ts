import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  StaffPermission,
  V1ConversionJournalPageView,
  V1ConversionStateView,
  V1DryRunView,
} from '@lfd/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { B2B_API_BASE } from '../../api/api-config';
import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ConversionDesFacturesPage } from './conversion-des-factures-page';

/**
 * Ce que ces cas tiennent : l'état et le rapport de l'essai se lisent ;
 * « Convertir » ne s'active que si la conversion est ouverte, permise et
 * l'essai propre sur autant de pièces qu'il en reste ; ouvrir et convertir
 * passent par une confirmation et portent une clé d'intention ; un refus
 * s'affiche avec le message du serveur ; sans le droit d'écriture, aucun geste.
 */

const BASE = `${B2B_API_BASE}/admin/accounting/v1-conversion`;
const JOURNAL = `${BASE}/journal`;

const CLEAN_RUN: V1DryRunView = {
  at: '2026-12-04T10:00:00.000Z',
  clean: true,
  pieces: 2,
  durationMs: 1500,
  report: [
    {
      invoiceId: 'inv_1',
      number: 'F-0001',
      level: 'sha',
      logoChanged: false,
      firstDifference: null,
      differingImages: 0,
    },
    {
      invoiceId: 'inv_2',
      number: 'F-0002',
      level: 'contenu',
      logoChanged: true,
      firstDifference: null,
      differingImages: 1,
    },
  ],
};

const READY: V1ConversionStateView = {
  remainingPieces: 2,
  maxPieces: 100,
  openUntil: '2026-12-04T12:00:00.000Z',
  calendar: { status: 'open' },
  lastDryRun: CLEAN_RUN,
};

const EMPTY_JOURNAL: V1ConversionJournalPageView = {
  entries: [],
  total: 0,
  page: 1,
  pageSize: 50,
};

const READER: readonly StaffPermission[] = ['invoicing_v1_conversion:read'];
const WRITER: readonly StaffPermission[] = [
  'invoicing_v1_conversion:read',
  'invoicing_v1_conversion:write',
];

type Fixture = ComponentFixture<ConversionDesFacturesPage>;

interface Harness {
  readonly fixture: Fixture;
  readonly http: HttpTestingController;
}

async function render(
  state: V1ConversionStateView,
  permissions: readonly StaffPermission[] = WRITER,
): Promise<Harness> {
  const store: Pick<PermissionsStore, 'can'> = {
    can: (permission: StaffPermission): boolean => permissions.includes(permission),
  };
  TestBed.configureTestingModule({
    imports: [ConversionDesFacturesPage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: PermissionsStore, useValue: store },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn() } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(ConversionDesFacturesPage);
  fixture.detectChanges();
  http.expectOne(BASE).flush(state);
  await settle(fixture);
  http.expectOne((request) => request.url === JOURNAL).flush(EMPTY_JOURNAL);
  await settle(fixture);
  return { fixture, http };
}

async function settle(fixture: Fixture): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

const host = (fixture: Fixture): HTMLElement => fixture.nativeElement as HTMLElement;

function button(fixture: Fixture, selector: string): HTMLButtonElement {
  const found = host(fixture).querySelector<HTMLButtonElement>(selector);
  if (found === null) throw new Error(`Aucun bouton ${selector}`);
  return found;
}

/** Le bouton de confirmation de la rangée ouverte par `fold-inline-confirm`. */
function confirmButton(fixture: Fixture, label: string): HTMLButtonElement {
  const found = [...host(fixture).querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) =>
      candidate.textContent?.trim() === label && !candidate.hasAttribute('data-convert'),
  );
  if (found === undefined) throw new Error(`Aucune confirmation « ${label} »`);
  return found;
}

describe('ConversionDesFacturesPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('montre l’état, le total par niveau et le rapport de l’essai', async () => {
    const { fixture } = await render(READY);
    const text = host(fixture).textContent ?? '';
    expect(host(fixture).querySelector('[data-remaining]')?.textContent).toContain('2');
    expect(host(fixture).querySelector('[data-window]')?.textContent).toContain('Ouvert jusqu');
    expect(text).toContain('F-0001');
    expect(text).toContain('Prouvée par le contenu');
    expect(host(fixture).querySelector('[data-total="sha"]')?.textContent).toContain('1');
    expect(host(fixture).querySelectorAll('[data-logo]')).toHaveLength(1);
  });

  it('active « Convertir » quand tout est réuni', async () => {
    const { fixture } = await render(READY);
    expect(button(fixture, '[data-convert]').disabled).toBe(false);
  });

  it.each([
    ['fermée', { ...READY, openUntil: null }],
    [
      'interdite par le calendrier',
      { ...READY, calendar: { status: 'forbidden' as const, until: '2026-12-04T13:45:00.000Z' } },
    ],
    ['commerce injoignable', { ...READY, calendar: { status: 'unreachable' as const } }],
    ['sans essai', { ...READY, lastDryRun: null }],
    ['essai non propre', { ...READY, lastDryRun: { ...CLEAN_RUN, clean: false } }],
    ['pièces changées depuis l’essai', { ...READY, remainingPieces: 3 }],
  ])('désactive « Convertir » : %s', async (_case, state: V1ConversionStateView) => {
    const { fixture } = await render(state);
    expect(button(fixture, '[data-convert]').disabled).toBe(true);
  });

  it('convertit après une confirmation qui dit le nombre de pièces et l’irréversibilité', async () => {
    const { fixture, http } = await render(READY);
    button(fixture, '[data-convert]').click();
    await settle(fixture);
    const text = host(fixture).textContent ?? '';
    expect(text).toContain('2 pièces seront converties');
    expect(text).toContain('Irréversible : le corps v1 n’est pas gardé, le PDF archivé l’est.');
    http.expectNone(`${BASE}/conversions`);

    confirmButton(fixture, 'Convertir').click();
    await settle(fixture);
    const request = http.expectOne(`${BASE}/conversions`);
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    request.flush(null);
    await settle(fixture);
    http.expectOne(BASE).flush({ ...READY, remainingPieces: 0, lastDryRun: null });
    await settle(fixture);
    http.expectOne((r) => r.url === JOURNAL).flush(EMPTY_JOURNAL);
  });

  it('ouvre la conversion après confirmation, avec une clé d’intention', async () => {
    const { fixture, http } = await render({ ...READY, openUntil: null });
    button(fixture, '[data-open]').click();
    await settle(fixture);
    expect(host(fixture).textContent).toContain('pour deux heures');
    http.expectNone(`${BASE}/window`);

    confirmButton(fixture, 'Ouvrir').click();
    await settle(fixture);
    const request = http.expectOne(`${BASE}/window`);
    expect(request.request.headers.get('Idempotency-Key')).toBeTruthy();
    request.flush(null);
    await settle(fixture);
    http.expectOne(BASE).flush(READY);
    await settle(fixture);
  });

  it('affiche le refus du serveur avec son message', async () => {
    const { fixture, http } = await render(READY);
    button(fixture, '[data-dry-run]').click();
    await settle(fixture);
    http
      .expectOne(`${BASE}/dry-runs`)
      .flush(
        { message: 'Plus de 100 pièces v1 : l’essai est refusé.' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(fixture);
    http.expectOne(BASE).flush(READY);
    await settle(fixture);
    expect(host(fixture).querySelector('[data-refusal]')?.textContent).toContain(
      'Plus de 100 pièces v1 : l’essai est refusé.',
    );
  });

  it('sans le droit d’écriture, aucun geste', async () => {
    const { fixture } = await render(READY, READER);
    expect(host(fixture).querySelector('[data-open]')).toBeNull();
    expect(host(fixture).querySelector('[data-dry-run]')).toBeNull();
    expect(host(fixture).querySelector('[data-convert]')).toBeNull();
  });
});
