import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type {
  SeatingPlanSourceView,
  SeatingPlanView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FloorDesigner, TableForm } from '@lfd/seating-ui';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import {
  booking,
  celebration,
  layout,
  lookup,
  plan,
  request,
  room,
  source,
  space,
  tableModel,
} from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingSettingsPanel } from '../seating-settings-panel/seating-settings-panel';
import { SeatingPlanPage } from './seating-plan-page';

const WRITE: readonly StaffPermission[] = ['seating_plans:read', 'seating_plans:write'];
const SESSION = { type: 'folie_event_session', id: 's_1' };
const PLACEMENT = { bookingRefs: ['A'], tableIds: ['t_1'], sectionNumber: null };

async function render(
  held: SeatingPlanView | null,
  granted = WRITE,
  sources: readonly SeatingPlanSourceView[] = [],
) {
  const api = {
    plan: vi.fn(async () => lookup(held, sources)),
    rooms: vi.fn(async () => [room(), room({ id: 'old', archived: true })]),
    tableModels: vi.fn(async () => [tableModel(), tableModel({ id: 'old', archived: true })]),
    openPlan: vi.fn(async () => undefined),
    carryPlan: vi.fn(async () => undefined),
    decideRequest: vi.fn(async () => undefined),
    place: vi.fn(async (): Promise<void> => undefined),
    addTable: vi.fn(async () => undefined),
    addSpace: vi.fn(async () => undefined),
    layOutSpace: vi.fn(async () => undefined),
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
    const payload = {
      roomId: null,
      setupId: null,
      widthCm: 900,
      lengthCm: 700,
      seatedCategoryIds: ['dinner'],
    };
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

  it('les fêtes viennent du plan, et suivent sa relecture', async () => {
    const guests = [booking('A', [null])];
    const { fixture, page, root, api } = await render(plan(guests));
    const badge = () => root.querySelector('[data-booking="A"] [data-celebration]');
    expect(badge()).toBeNull();
    const celebrations = [celebration({ surprise: true })];
    api.plan.mockResolvedValue(lookup(plan(guests, undefined, [], { celebrations })));
    await page.reread();
    await fixture.whenStable();
    expect(badge()?.textContent).toContain('Anniversaire, surprise');
  });

  it('accepter une demande part au serveur, et se dit', async () => {
    const held = plan([booking('A', [null]), booking('B', [['t_1', 1]])], undefined, [], {
      requests: [request('A', 'B', { targetTableNumbers: [1] })],
    });
    const { page, root, api, fixture } = await render(held);
    expect(root.querySelector('[data-request]')?.textContent).toContain('rejoindre la table 1');
    await page.decide({ requestId: 'A-B', accepted: true });
    await fixture.whenStable();
    expect(api.decideRequest).toHaveBeenCalledExactlyOnceWith(SESSION, 'A-B', { accepted: true });
    expect(root.querySelector('[data-outcome]')?.textContent).toBe(
      'Demande acceptée. Personne n’a changé de place.',
    );
  });

  it('propose de reprendre le plan d’une autre date, puis montre le plan repris', async () => {
    const { fixture, page, root, api } = await render(null, WRITE, [source('s_0')]);
    expect(root.querySelector('app-fe-seating-plan-sources')).not.toBeNull();
    api.plan.mockResolvedValue(lookup(plan([])));
    await page.carry(source('s_0').subject);
    await fixture.whenStable();
    expect(api.carryPlan).toHaveBeenCalledExactlyOnceWith(SESSION, {
      source: { type: 'folie_event_session', id: 's_0' },
    });
    expect(root.querySelector('lfd-seating-board')).not.toBeNull();
  });

  it('d’un report, ne propose que la reprise ; d’une autre date, aussi un plan neuf', async () => {
    const opening = (root: Element) => root.querySelector('app-fe-seating-plan-opening');
    const report = { ...source('s_0'), carriesGuests: true };
    expect(opening((await render(null, WRITE, [report])).root)).toBeNull();
    TestBed.resetTestingModule();
    const other = { ...source('s_0'), carriesGuests: false };
    expect(opening((await render(null, WRITE, [other])).root)).not.toBeNull();
  });

  describe('un réglage de table non enregistré', () => {
    async function edit() {
      const shown = await render(plan([]));
      const { fixture, root } = shown;
      const button = (label: string) =>
        [...root.querySelectorAll<HTMLElement>('fold-view-toggle [role="radio"]')].find((radio) =>
          radio.textContent?.includes(label),
        );
      button('Arranger les tables')?.click();
      await fixture.whenStable();
      const designer = fixture.debugElement.query(By.directive(FloorDesigner))
        .componentInstance as FloorDesigner;
      designer.select('t_1');
      await fixture.whenStable();
      const form = fixture.debugElement.query(By.directive(TableForm))
        .componentInstance as TableForm;
      return { ...shown, button, form };
    }

    it('retient la sortie une fois, et l’onglet', async () => {
      const { fixture, page, root, form } = await edit();
      const closing = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(page.canLeave()).toBe(true);
      expect(closing()).toBe(false);
      form.set({ seats: 6 });
      expect(closing()).toBe(true);
      expect(page.canLeave()).toBe(false);
      await fixture.whenStable();
      expect(root.querySelector('[data-leave-warned]')).not.toBeNull();
      expect(page.canLeave()).toBe(true);
      // Une saisie reprise redemande.
      form.set({ seats: 8 });
      expect(page.canLeave()).toBe(false);
    });

    it('retient aussi le passage à « Placer les convives »', async () => {
      const { fixture, root, form, button } = await edit();
      form.set({ seats: 6 });
      button('Placer les convives')?.click();
      await fixture.whenStable();
      expect(root.querySelector('lfd-floor-designer')).not.toBeNull();
      expect(root.querySelector('[data-leave-warned]')).not.toBeNull();
      expect(button('Arranger les tables')?.getAttribute('aria-checked')).toBe('true');
      button('Placer les convives')?.click();
      await fixture.whenStable();
      expect(root.querySelector('lfd-seating-board')).not.toBeNull();
    });
  });

  /** Régression : un clic sur le retour partait deux fois, et la seconde passait la garde. */
  it('le lien de retour ne demande qu’une sortie par clic', async () => {
    const { root } = await render(plan([]), [...WRITE, 'folie_event_programme:read']);
    const leave = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    root.querySelector<HTMLAnchorElement>('fold-back-link a')?.click();
    expect(leave).toHaveBeenCalledOnce();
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

  it('un espace ajouté dit les numéros qui ont changé', async () => {
    const { fixture, page, root, api } = await render(plan([]));
    const payload = { roomId: 'room_1', setupId: 'setup_1', xCm: 1000, yCm: 0 };
    await page.addSpace(payload);
    await fixture.whenStable();
    expect(api.addSpace).toHaveBeenCalledExactlyOnceWith(SESSION, payload);
    expect(root.querySelector('[data-outcome]')?.textContent).toBe(
      'Folie Ground : ajouté au plan. Le numéro 1 était déjà pris : sa table a reçu le suivant.',
    );
  });

  it('posé sans table, il ne change aucun numéro', async () => {
    const { fixture, page, root } = await render(plan([]));
    await page.addSpace({ roomId: 'room_1', setupId: null, xCm: 1000, yCm: 0 });
    await fixture.whenStable();
    expect(root.querySelector('[data-outcome]')?.textContent).toBe(
      'Folie Ground : ajouté au plan.',
    );
  });

  it('changer une mise en place : seules les tables des AUTRES espaces prennent un numéro', async () => {
    const tables = { t_1: layout(1), t_2: layout(2, { xCm: 1500 }) };
    const spaces = [space(1), space(2, { xCm: 1000 })];
    const { fixture, page, root, api } = await render(plan([], tables, [], { spaces }));
    const said = async () => {
      await fixture.whenStable();
      return root.querySelector('[data-outcome]')?.textContent;
    };
    await page.layOutSpace({ number: 1, to: { setupId: 'setup_1' } });
    expect(api.layOutSpace).toHaveBeenLastCalledWith(SESSION, 1, { setupId: 'setup_1' });
    // La table 1 part avec l'ancienne mise en place : son numéro est libre.
    expect(await said()).toBe('Espace 1 : mise en place changée.');
    await page.layOutSpace({ number: 1, to: { setupId: null } });
    expect(await said()).toBe('Espace 1 : plus aucune table.');
  });

  it('un refus de changer la mise en place garde les mots du serveur', async () => {
    const { fixture, page, root, api } = await render(plan([]));
    api.layOutSpace.mockRejectedValueOnce(refusal('Quelqu’un est assis à la table 1.'));
    await page.layOutSpace({ number: 1, to: { setupId: 'setup_1' } });
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain(
      'Quelqu’un est assis à la table 1.',
    );
  });

  it('les espaces du lieu illisibles n’empêchent pas de lire un plan ouvert', async () => {
    const { page, api, root, fixture, notify } = await render(plan([]));
    api.rooms.mockRejectedValueOnce(new Error('panne'));
    await page.load();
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
