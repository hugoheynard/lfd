import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SeatingServiceSheetView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { permissions, settle } from '../__tests__/fixtures';
import { allergies, serviceGuest, serviceSheet } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingAllergiesPanel } from '../seating-allergies-panel/seating-allergies-panel';
import { SeatingServicePage } from './seating-service-page';

const ALL: readonly StaffPermission[] = [
  'seating_plans:read',
  'seating_plans:write',
  'seating_allergies:read',
  'seating_allergies:write',
];
const NUTS = { kind: 'category', key: 'nuts', label: 'Fruits à coque' } as const;
const ADA = serviceGuest('g_1', { name: 'Ada', allergies: allergies() });
const ADA_NUTS = serviceGuest('g_1', {
  name: 'Ada',
  allergies: allergies({ answer: 'declared', choices: [NUTS] }),
});
const FIRST = serviceSheet([ADA]);
const LATER = '2026-01-10T18:50:00.000Z';
const CHANGED = serviceSheet([ADA_NUTS], { fingerprint: 'f2', readAt: LATER });

async function render(held: SeatingServiceSheetView = FIRST, granted = ALL) {
  const api = { serviceSheet: vi.fn(async () => held) };
  const open = vi.fn(() => ({ closed: Promise.resolve<string | undefined>(undefined) }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      permissions(...granted),
      { provide: SeatingApi, useValue: api },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(SeatingServicePage);
  fixture.componentRef.setInput('id', 'ev_1');
  fixture.componentRef.setInput('sessionId', 's_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, api, open };
}

describe('SeatingServicePage', () => {
  it('signale un changement SANS remplacer ce qu’on lit, puis l’affiche', async () => {
    const { fixture, page, root, api } = await render();
    api.serviceSheet.mockResolvedValue(CHANGED);
    await page.check();
    await fixture.whenStable();
    expect(root.querySelector('[data-changed]')?.textContent).toContain(
      'La fiche a changé depuis 19 h 42.',
    );
    expect(root.querySelector('[data-read-at]')?.textContent).toContain('19 h 42');
    expect(root.textContent).not.toContain('Fruits à coque');
    page.showNewer();
    await fixture.whenStable();
    expect(root.textContent).toContain('Fruits à coque');
    expect(root.querySelector('[data-read-at]')?.textContent).toContain('19 h 50');
    expect(root.querySelector('[data-changed]')).toBeNull();
  });

  it('relue identique, seule l’heure avance', async () => {
    const { fixture, page, root, api } = await render();
    api.serviceSheet.mockResolvedValue(serviceSheet([ADA], { readAt: LATER }));
    await page.check();
    await fixture.whenStable();
    expect(root.querySelector('[data-changed]')).toBeNull();
    expect(root.querySelector('[data-read-at]')?.textContent).toContain('19 h 50');
  });

  it('se relit au retour sur l’onglet', async () => {
    const { api } = await render();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(api.serviceSheet).toHaveBeenCalledTimes(2);
  });

  it('une relecture ratée se dit et garde la fiche ; un accès perdu la retire', async () => {
    const { fixture, page, root, api } = await render(serviceSheet([ADA_NUTS]));
    api.serviceSheet.mockRejectedValueOnce(new Error('réseau'));
    await page.check();
    await fixture.whenStable();
    expect(root.querySelector('[data-reread-failed]')?.textContent).toContain('19 h 42');
    expect(root.textContent).toContain('Fruits à coque');
    api.serviceSheet.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    await page.check();
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Fruits à coque');
    expect(root.textContent).toContain('Impossible d’ouvrir cette fiche');
  });

  it('le droit de lire les allergies retiré, elles quittent l’écran sans attendre', async () => {
    const { fixture, page, root, api } = await render(serviceSheet([ADA_NUTS]));
    api.serviceSheet.mockResolvedValue(
      serviceSheet([serviceGuest('g_1')], {
        fingerprint: 'f3',
        allergiesVisible: false,
        unansweredCount: null,
      }),
    );
    await page.check();
    await fixture.whenStable();
    expect(root.textContent).not.toContain('Fruits à coque');
    expect(root.textContent).toContain('Accès réservé');
  });

  it('après son propre geste, la fiche neuve s’affiche tout de suite', async () => {
    const { fixture, page, root, api, open } = await render();
    open.mockReturnValueOnce({ closed: Promise.resolve('Réponse enregistrée.') });
    api.serviceSheet.mockResolvedValue(CHANGED);
    await page.askAllergies(ADA);
    await fixture.whenStable();
    expect(open).toHaveBeenCalledExactlyOnceWith(SeatingAllergiesPanel, {
      data: expect.objectContaining({ guestRef: 'g_1', guestName: 'Ada', held: allergies() }),
    });
    expect(root.querySelector('[data-outcome]')?.textContent).toBe('Réponse enregistrée.');
    expect(root.textContent).toContain('Fruits à coque');
  });

  it('sans les droits d’écrire, on lit et on imprime', async () => {
    const { page, root, open } = await render(FIRST, [
      'seating_plans:read',
      'seating_allergies:read',
    ]);
    expect(root.querySelector('[data-record-allergies], [data-new-celebration]')).toBeNull();
    expect(root.querySelector('[data-print]')).not.toBeNull();
    await page.askAllergies(ADA);
    await page.askCelebration(null);
    expect(open).not.toHaveBeenCalled();
  });

  it('s’imprime seule, sans le menu', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { page, root } = await render();
    expect(root.classList).toContain('print-standalone');
    page.print();
    expect(print).toHaveBeenCalledOnce();
    print.mockRestore();
  });
});
