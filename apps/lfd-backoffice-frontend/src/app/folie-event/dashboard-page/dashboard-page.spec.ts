import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieEventDashboardView, StaffPermission } from '@lfd/backoffice-contracts';
import { sizedMedia } from '@lfd/front-ops/media-source';
import { describe, expect, it, vi } from 'vitest';

import { dashboard, weekSession } from '../__tests__/dashboard-fixtures';
import { permissions, settle } from '../__tests__/fixtures';
import { DashboardService } from '../data/dashboard.service';
import { DoorService } from '../data/door.service';
import { MinuteClock } from '../data/minute-clock';
import { DashboardPage } from './dashboard-page';

/** Le mardi 5 janvier 2027, 10 h à Paris. */
const NOW = Date.parse('2027-01-05T09:00:00Z');

async function render(held = dashboard(), granted: readonly StaffPermission[] = []) {
  const api = {
    week: vi.fn(async (_day?: string): Promise<FolieEventDashboardView> => held),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DashboardService, useValue: api },
      { provide: DoorService, useValue: {} },
      permissions(...granted),
    ],
  });
  TestBed.overrideComponent(DashboardPage, {
    set: { providers: [{ provide: MinuteClock, useValue: { now: signal(NOW) } }] },
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(DashboardPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, api, navigate };
}

const textOf = (root: Element, selector: string): string =>
  (root.querySelector(selector)?.textContent ?? '').replace(/\s+/gu, ' ').trim();

describe('DashboardPage', () => {
  it('montre la semaine en calendrier : jour, heure, affiche, remplissage', async () => {
    const { root } = await render();
    expect(textOf(root, '[data-week]')).toBe('Du 4 janvier au 10 janvier 2027');
    const tuesday = root.querySelector('[data-day="2027-01-05"]');
    expect(root.querySelectorAll('[data-day]')).toHaveLength(7);
    expect(tuesday?.querySelector('img')?.getAttribute('src')).toBe(
      sizedMedia('https://media.test/fondance.jpg', 720),
    );
    for (const text of ['mardi', '5 janvier', '19:30 – 23:30', 'Fondance', '30 / 120']) {
      expect(tuesday?.textContent).toContain(text);
    }
    expect(tuesday?.querySelector('a')?.getAttribute('href')).toBe('/folie-event/evenements/ev_1');
    expect(root.querySelector('[aria-current="date"]')?.textContent).toContain('mercredi');
  });

  it('au téléphone, la forme courte double la phrase sans la dire deux fois', async () => {
    const { root } = await render();
    const short = root.querySelector('[data-short-week]');
    expect(short?.textContent).toBe('4 – 10 janvier');
    expect(short?.getAttribute('aria-hidden')).toBe('true');
    const growth = root.querySelector('[data-tickets] .growth .short');
    expect(growth?.textContent).toBe('+12 %');
    expect(growth?.getAttribute('aria-hidden')).toBe('true');
    expect(textOf(root, '.caption')).toContain('Encaissé avant remboursement');
  });

  it('met la plus grande soirée en affiche, avec son compte à rebours', async () => {
    const course = weekSession({ sessionId: 's_2', title: 'Cours de sport', capacity: 30 });
    const { root } = await render(
      dashboard({ today: '2027-01-05', sessions: [course, weekSession()] }),
    );
    const headliner = root.querySelector('[data-headliner]');
    expect(headliner?.getAttribute('data-headliner')).toBe('s_1');
    for (const text of ['Ce soir, 19:30', 'Dans 9 h 30', 'Fondance', 'Folie Ground', '25 %']) {
      expect(headliner?.textContent).toContain(text);
    }
    // La petite séance tient sur une ligne, l'autre garde son affiche.
    expect(root.querySelector('[data-session="s_2"]')?.classList).toContain('compact');
    expect(root.querySelector('[data-session="s_1"]')?.classList).not.toContain('compact');
  });

  it('une soirée complète le dit, à la place du pourcentage', async () => {
    const { root } = await render(dashboard({ sessions: [weekSession({ taken: 120 })] }));
    expect(root.querySelector('[data-headliner] [data-full]')?.textContent).toContain('Complet');
    expect(root.querySelector('[data-headliner]')?.textContent).not.toContain('100 %');
  });

  it('« Focus » ou « Semaine » : le choix va dans l’adresse, et sans affiche il disparaît', async () => {
    const { fixture, root, navigate } = await render();
    const pressed = (name: string) =>
      root.querySelector(`[data-${name}]`)?.getAttribute('aria-pressed');
    expect([pressed('focus'), pressed('week-view')]).toEqual(['true', 'false']);
    root.querySelector<HTMLButtonElement>('[data-week-view]')?.click();
    expect(navigate).toHaveBeenLastCalledWith(['/folie-event'], {
      queryParams: { vue: 'semaine' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    fixture.componentRef.setInput('vue', 'semaine');
    await fixture.whenStable();
    expect([pressed('focus'), pressed('week-view')]).toEqual(['false', 'true']);
    TestBed.resetTestingModule();
    const bare = await render(dashboard({ sessions: [weekSession({ status: 'draft' })] }));
    expect(bare.root.querySelector('.switch')).toBeNull();
    expect(bare.root.querySelector('.content.focused')).toBeNull();
  });

  it('un trait par jour, nommé, celui qu’on regarde marqué', async () => {
    const { root } = await render();
    const marks = [...root.querySelectorAll('app-fe-week-marks button')];
    expect(marks).toHaveLength(7);
    // La couleur ne le dit pas seule.
    expect(marks[1]?.getAttribute('aria-label')).toBe('mardi 5 janvier, des événements');
    expect(marks[2]?.getAttribute('aria-label')).toBe('mercredi 6 janvier, rien');
    expect(marks[2]?.classList).toContain('empty');
    expect(marks.filter((mark) => mark.getAttribute('aria-current') === 'true')).toHaveLength(1);
  });

  it('la carte dit la vente, « Complet » et « Terminé », et mène au bilan', async () => {
    const lesson = weekSession({
      sessionId: 's_fini',
      startsAt: '2027-01-05T07:00:00.000Z',
      endsAt: '2027-01-05T08:00:00.000Z',
    });
    const full = weekSession({ sessionId: 's_plein', soldOut: true });
    const { root } = await render(
      dashboard({ today: '2027-01-05', sessions: [lesson, full, weekSession()] }),
    );
    const card = (id: string) => root.querySelector(`[data-session="${id}"]`);
    expect(card('s_fini')?.classList).toContain('past');
    expect(card('s_fini')?.querySelector('[data-past]')?.textContent).toContain('Terminé');
    expect(card('s_plein')?.querySelector('[data-full]')?.textContent).toContain('Complet');
    expect(card('s_plein')?.querySelector('[data-sale]')).toBeNull();
    expect(card('s_1')?.querySelector('[data-sale]')?.textContent).toContain(
      'Billets jusqu’au début',
    );
    expect(card('s_1')?.querySelector('[data-stats]')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1/bilan',
    );
    // Sans le droit de la porte, pas de « Scanner ».
    expect(root.querySelector('[data-session] [data-scan]')).toBeNull();
  });

  it('annonce les brouillons à venir, un événement compté une fois, à qui peut publier', async () => {
    const draft = weekSession({ sessionId: 'd1', eventId: 'ev_d', status: 'draft' });
    const over = weekSession({
      sessionId: 'd3',
      eventId: 'ev_past',
      status: 'draft',
      startsAt: '2027-01-04T07:00:00.000Z',
      endsAt: '2027-01-04T08:00:00.000Z',
    });
    const held = dashboard({
      sessions: [draft, { ...draft, sessionId: 'd2' }, over, weekSession()],
    });
    const { root } = await render(held, ['folie_event_programme:write']);
    expect(textOf(root, '[data-drafts]')).toContain(
      '1 événement de cette semaine est en brouillon',
    );
    expect(root.querySelector('[data-publish-drafts]')?.getAttribute('href')).toBe(
      '/folie-event/evenements?onglet=draft',
    );
    expect(root.querySelectorAll('[data-to-publish]')).toHaveLength(2);
    expect(root.querySelector('[data-session="d3"] [data-to-publish]')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render(held)).root.querySelector('[data-drafts]')).toBeNull();
  });

  it('chaque jour dit son nombre d’événements, sauf un jour vide', async () => {
    const pair = [weekSession(), weekSession({ sessionId: 's_2' })];
    const { root } = await render(dashboard({ sessions: pair }));
    expect(textOf(root, '[data-day="2027-01-05"] [data-count]')).toBe('2 événements');
    expect(root.querySelector('[data-day="2027-01-07"] [data-count]')).toBeNull();
  });

  it('sans soirée ouverte, pas d’affiche', async () => {
    const { root } = await render(dashboard({ sessions: [weekSession({ status: 'draft' })] }));
    expect(root.querySelector('[data-headliner]')).toBeNull();
    expect(root.querySelector('[data-session]')).not.toBeNull();
  });

  it('dit le remplissage, les billets pris, l’encaissé et leur croissance', async () => {
    const { root } = await render();
    expect(textOf(root, '[data-filling]')).toContain('25 %');
    expect(textOf(root, '[data-tickets]')).toContain('+12 % par rapport à la semaine d’avant');
    expect(textOf(root, '[data-collected]')).toContain('−25 %');
    expect(textOf(root, '[data-collected]')).toContain('Avant remboursement');
  });

  it('la bande annonce la prochaine soirée, et mène à elle', async () => {
    const { root } = await render(dashboard({ today: '2027-01-05' }));
    expect(root.querySelectorAll('h1')).toHaveLength(1);
    const next = root.querySelector('[data-next]');
    expect(next?.textContent).toContain('Fondance');
    expect(next?.textContent).toContain('Aujourd’hui');
    expect(next?.querySelector('a')?.getAttribute('href')).toBe('/folie-event/evenements/ev_1');
  });

  it('une semaine passée n’a plus de prochaine soirée ; une annulée ne se compte pas', async () => {
    const past = await render(dashboard({ today: '2027-01-20' }));
    expect(textOf(past.root, '[data-next]')).toContain('Plus rien à venir');
    TestBed.resetTestingModule();
    const cancelled = [weekSession({ status: 'cancelled' })];
    const { root } = await render(dashboard({ today: '2027-01-04', sessions: cancelled }));
    expect(textOf(root, '[data-next]')).toBe('Événements—Plus rien à venir cette semaine.');
  });

  it('une semaine à venir n’a pas de croissance, et une affiche manquante se remplace', async () => {
    const coming = dashboard({
      today: '2026-12-30',
      sales: null,
      sessions: [weekSession({ posterUrl: null, status: 'cancelled' })],
      filling: { taken: 0, capacity: 0 },
    });
    const { root } = await render(coming);
    expect(textOf(root, '[data-tickets]')).toContain('n’a pas commencé');
    expect(textOf(root, '[data-filling]')).toContain('Aucun événement ouvert');
    expect(root.querySelector('[data-no-poster]')).not.toBeNull();
    // Une annulée se voit, mais ne se remplit plus.
    expect(root.querySelector('[data-session]')?.textContent).toContain('Annulé');
    expect(root.querySelector('[data-session] fold-meter')).toBeNull();
  });

  it('l’adresse dit toujours la semaine, sans la relire', async () => {
    const { fixture, api, navigate } = await render();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/folie-event'], {
      queryParams: { semaine: '2027-01-04' },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    fixture.componentRef.setInput('semaine', '2027-01-04');
    await fixture.whenStable();
    expect(api.week).toHaveBeenCalledOnce();
  });

  it('changer de semaine passe par l’adresse', async () => {
    const { fixture, page, api, navigate } = await render();
    await page.go(1);
    expect(navigate).toHaveBeenLastCalledWith(['/folie-event'], {
      queryParams: { semaine: '2027-01-11' },
      queryParamsHandling: 'merge',
      replaceUrl: false,
    });
    fixture.componentRef.setInput('semaine', '2027-01-11');
    await fixture.whenStable();
    expect(api.week).toHaveBeenLastCalledWith('2027-01-11');
    await page.go(0);
    expect(navigate).toHaveBeenLastCalledWith(['/folie-event'], {
      queryParams: { semaine: null },
      queryParamsHandling: 'merge',
      replaceUrl: false,
    });
  });

  it('un échec se dit', async () => {
    const { fixture, page, root, api } = await render();
    api.week.mockRejectedValueOnce(new Error('réseau'));
    await page.load();
    await fixture.whenStable();
    expect(root.textContent).toContain('Impossible de charger la semaine');
  });
});
