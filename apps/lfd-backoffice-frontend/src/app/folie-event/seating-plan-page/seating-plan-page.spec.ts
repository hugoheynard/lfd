import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SeatingPlanView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import {
  booking,
  celebration,
  layout,
  lookup,
  plan,
  room,
  serviceSheet,
} from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingSettingsPanel } from '../seating-settings-panel/seating-settings-panel';
import { SeatingPlanPage } from './seating-plan-page';

const WRITE: readonly StaffPermission[] = ['seating_plans:read', 'seating_plans:write'];
const SESSION = { type: 'folie_event_session', id: 's_1' };
const PLACEMENT = { bookingRefs: ['A'], tableIds: ['t_1'] };

async function render(held: SeatingPlanView | null, granted = WRITE) {
  const api = {
    plan: vi.fn(async () => lookup(held)),
    serviceSheet: vi.fn(async () =>
      serviceSheet([], { unseatedCelebrations: [celebration({ surprise: true })] }),
    ),
    rooms: vi.fn(async () => [room(), room({ id: 'old', archived: true })]),
    openPlan: vi.fn(async () => undefined),
    place: vi.fn(async (): Promise<void> => undefined),
    addTable: vi.fn(async () => undefined),
    changeTable: vi.fn(async () => undefined),
  };
  const open = vi.fn(() => ({ closed: Promise.resolve(true) }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: SeatingApi, useValue: api },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(SeatingPlanPage);
  fixture.componentRef.setInput('id', 'ev_1');
  fixture.componentRef.setInput('sessionId', 's_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, api, open, notify };
}

describe('SeatingPlanPage', () => {
  it('sans plan, propose de l’ouvrir avec les salles en service', async () => {
    const { fixture, page, root, api } = await render(null);
    expect(api.rooms).toHaveBeenCalledExactlyOnceWith({ type: 'folie_event_venue', id: 'v_1' });
    expect(root.querySelector('app-fe-seating-plan-opening')).not.toBeNull();
    api.plan.mockResolvedValue(lookup(plan([], {})));
    const payload = { roomId: null, widthCm: 900, lengthCm: 700, seatedCategoryIds: ['dinner'] };
    await page.open(payload);
    await fixture.whenStable();
    expect(api.openPlan).toHaveBeenCalledExactlyOnceWith(SESSION, payload);
    // Une salle vide commence par ses tables.
    expect(root.querySelector('lfd-floor-designer')).not.toBeNull();
  });

  it('un geste réussi relit le plan et s’annonce', async () => {
    const { fixture, page, root, api } = await render(plan([booking('A', [null])]));
    api.plan.mockResolvedValue(lookup(plan([booking('A', [['t_1', 1]])])));
    await page.place(PLACEMENT);
    await fixture.whenStable();
    expect(api.place).toHaveBeenCalledExactlyOnceWith(SESSION, PLACEMENT);
    expect(root.querySelector('[data-outcome]')?.textContent).toBe('C’est placé.');
    expect(root.querySelector('[data-summary]')?.textContent).toContain('1 sur 1 convive');
  });

  it('un refus montre ses mots ET l’état du serveur', async () => {
    const { fixture, page, root, api } = await render(plan([booking('A', [null, null])]));
    api.place.mockRejectedValueOnce(refusal('Il manque 2 places à la table 1.'));
    api.plan.mockResolvedValue(lookup(plan([booking('A', [null, null]), booking('B', [null])])));
    await page.place(PLACEMENT);
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Il manque 2 places à la table 1.',
    );
    expect(root.querySelector('[data-booking="B"]')).not.toBeNull();
    expect(root.querySelector('[data-outcome]')?.textContent).toBe('');
  });

  it('les célébrations de la fiche se voient sur le plan', async () => {
    const { root } = await render(plan([booking('A', [null])]));
    expect(root.querySelector('[data-booking="A"] [data-celebration]')?.textContent).toContain(
      'Anniversaire, surprise',
    );
  });

  it('sans la fiche, le plan reste utilisable et le dit', async () => {
    const { fixture, page, root, api } = await render(plan([booking('A', [null])]));
    api.serviceSheet.mockRejectedValueOnce(new Error('réseau'));
    await page.load();
    await fixture.whenStable();
    expect(root.querySelector('[data-celebrations-missing]')).not.toBeNull();
    expect(root.querySelector('lfd-seating-board')).not.toBeNull();
  });

  it('un geste attend la relecture du précédent', async () => {
    const { page, api } = await render(plan([booking('A', [null])]));
    let finish: () => void = () => undefined;
    api.place.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    const first = page.place(PLACEMENT);
    expect(page.busy()).toBe(true);
    await page.addTable(layout(2));
    expect(api.addTable).not.toHaveBeenCalled();
    finish();
    await first;
    expect(page.busy()).toBe(false);
    await page.addTable(layout(2));
    expect(api.addTable).toHaveBeenCalledExactlyOnceWith(SESSION, layout(2));
  });

  it('une relecture ratée se dit, et l’écran garde le dernier plan lu', async () => {
    const { fixture, page, root, api, notify } = await render(plan([booking('A', [null])]));
    api.plan.mockRejectedValueOnce(new Error('réseau'));
    await page.place(PLACEMENT);
    await fixture.whenStable();
    expect(notify.error).toHaveBeenCalledOnce();
    expect(root.querySelector('lfd-seating-board')).not.toBeNull();
  });

  it('les réglages s’ouvrent dans leur panneau, et le plan est relu', async () => {
    const held = plan([]);
    const { page, api, open } = await render(held);
    api.plan.mockClear();
    await page.settle();
    expect(open).toHaveBeenCalledExactlyOnceWith(SeatingSettingsPanel, {
      data: { plan: held, canWrite: true },
    });
    expect(api.plan).toHaveBeenCalledOnce();
  });

  it('en lecture seule : le plan se lit, aucun geste', async () => {
    const reader: readonly StaffPermission[] = ['seating_plans:read'];
    const { root } = await render(plan([booking('A', [null])]), reader);
    expect(root.querySelector('lfd-seating-board')).not.toBeNull();
    expect(root.querySelector('[data-place], [data-more], lfd-floor-designer')).toBeNull();
    TestBed.resetTestingModule();
    const none = await render(null, reader);
    expect(none.root.textContent).toContain('Pas encore de plan de table');
    expect(none.api.rooms).not.toHaveBeenCalled();
  });
});
