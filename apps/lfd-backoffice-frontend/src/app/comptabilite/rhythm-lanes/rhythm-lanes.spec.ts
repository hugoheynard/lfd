import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import type { BillingRhythmsCalendarView } from '@lfd/backoffice-contracts';

import { RhythmLanes } from './rhythm-lanes';

/**
 * Les jours ci-dessous sont ceux que le serveur rendrait ; ils ne sont comparés
 * qu'entre eux, jamais à l'horloge (règle des dates de fixture). L'axe est le
 * mois d'octobre 2026 : 31 jours, du 1er au 31 inclus.
 */
function calendar(over: Partial<BillingRhythmsCalendarView> = {}): BillingRhythmsCalendarView {
  return {
    legalEntityId: 'le1',
    today: '2026-10-08',
    month: '2026-10',
    startsOn: '2026-10-01',
    endsOn: '2026-11-01',
    preNotificationDays: 14,
    rhythms: [
      {
        mode: 'weekly',
        followed: true,
        payerCount: 2,
        periods: [
          {
            closesAt: '2026-10-11T22:00:00.000Z',
            invoicedOn: '2026-10-11',
            noticeOn: '2026-10-12',
            collectionDay: '2026-10-26',
            depositDeadline: { day: '2026-10-22', time: '16:00' },
            batchId: 'b_weekly',
            procedureId: 'le1~2026-10-12',
            procedureCode: 'PRL-261012-H',
            closureModes: ['weekly'],
          },
        ],
      },
      { mode: 'semimonthly', followed: false, payerCount: 0, periods: [] },
      {
        mode: 'monthly',
        followed: true,
        payerCount: 0,
        periods: [
          {
            // Clôture passée : seule son échéance tombe sur l'axe.
            closesAt: '2026-09-30T22:00:00.000Z',
            invoicedOn: '2026-09-30',
            noticeOn: '2026-10-01',
            collectionDay: '2026-10-15',
            depositDeadline: { day: '2026-10-13', time: '16:00' },
            batchId: null,
            procedureId: 'le1~2026-10-01',
            procedureCode: 'PRL-261001-M',
            closureModes: ['monthly'],
          },
          {
            closesAt: '2026-10-31T23:00:00.000Z',
            invoicedOn: '2026-10-31',
            noticeOn: '2026-11-01',
            // Hors de l'axe : la marque tombe, la phrase reste.
            collectionDay: '2026-11-16',
            depositDeadline: { day: '2026-11-12', time: '16:00' },
            batchId: null,
            procedureId: 'le1~2026-11-01',
            // Le « deux fois par mois » clôt le même jour : mutualisée.
            procedureCode: 'PRL-261101-BM',
            closureModes: ['monthly', 'semimonthly'],
          },
        ],
      },
    ],
    ...over,
  };
}

async function render(view: BillingRhythmsCalendarView): Promise<ComponentFixture<RhythmLanes>> {
  TestBed.configureTestingModule({ imports: [RhythmLanes], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(RhythmLanes);
  fixture.componentRef.setInput('calendar', view);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const root = (fixture: ComponentFixture<RhythmLanes>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const marks = (fixture: ComponentFixture<RhythmLanes>, row: number): HTMLElement[] => {
  const track = root(fixture).querySelectorAll('.lanes-track')[row];
  return [...(track?.querySelectorAll<HTMLElement>('.lanes-mark') ?? [])];
};

describe('RhythmLanes', () => {
  it('trois barres, dans l’ordre du serveur, chacune nommée', async () => {
    const fixture = await render(calendar());
    const names = [...root(fixture).querySelectorAll('.lanes-name strong')].map(
      (name) => name.textContent,
    );

    expect(names).toEqual(['Hebdomadaire', 'Deux fois par mois', 'Mensuel']);
  });

  it('met en évidence les rythmes suivis, et dit qui les suit', async () => {
    const fixture = await render(calendar());
    const tracks = [...root(fixture).querySelectorAll('.lanes-track')];

    expect(tracks.map((track) => track.classList.contains('is-followed'))).toEqual([
      true,
      false,
      true,
    ]);
    expect(root(fixture).textContent).toContain('2 clients');
    expect(root(fixture).textContent).toContain('Aucun client');
    expect(root(fixture).textContent).toContain('Par défaut · 0 client');
  });

  it('le mensuel dit aussi combien de clients le suivent, au bon nombre', async () => {
    const badgeOf = async (payerCount: number): Promise<string> => {
      const base = calendar();
      const fixture = await render(
        calendar({
          rhythms: base.rhythms.map((lane) =>
            lane.mode === 'monthly' ? { ...lane, payerCount } : lane,
          ),
        }),
      );
      TestBed.resetTestingModule();
      return root(fixture).querySelectorAll('.lanes-name')[2]?.textContent ?? '';
    };

    expect(await badgeOf(1)).toContain('Par défaut · 1 client');
    expect(await badgeOf(1)).not.toContain('1 clients');
    expect(await badgeOf(5)).toContain('Par défaut · 5 clients');
  });

  it('pose les quatre jalons aux jours servis, et date chacun en toutes lettres', async () => {
    const fixture = await render(calendar());
    const weekly = marks(fixture, 0);

    expect(weekly.map((mark) => mark.dataset['kind'])).toEqual([
      'closure',
      'notice',
      'deposit',
      'collection',
    ]);
    // Clôture au bord du 12 (11 jours sur 31), dépôt le 22 à 16h (21 + 2/3),
    // échéance au milieu du 26 (25,5 / 31).
    expect(Number.parseFloat(weekly[0]?.style.left ?? '')).toBeCloseTo((11 / 31) * 100, 5);
    expect(Number.parseFloat(weekly[2]?.style.left ?? '')).toBeCloseTo(
      ((21 + 2 / 3) / 31) * 100,
      5,
    );
    expect(Number.parseFloat(weekly[3]?.style.left ?? '')).toBeCloseTo((25.5 / 31) * 100, 5);
    expect(weekly[0]?.title).toBe(
      'PRL-261012-H — clôture le 12 octobre 2026 à 00h00 — factures du 11 octobre 2026',
    );
    expect(weekly[1]?.title).toBe('Avis de prélèvement le 12 octobre 2026');
    expect(weekly[2]?.title).toBe('Dépôt avant le 22 octobre 2026 à 16h00');
    expect(weekly[3]?.title).toBe('Prélèvement le 26 octobre 2026');
  });

  it('une clôture mutualisée porte un repère ; les autres non', async () => {
    const fixture = await render(calendar());
    const pooled = [...root(fixture).querySelectorAll<HTMLElement>('.lanes-mark[data-pooled]')];

    expect(pooled.map((mark) => mark.title)).toEqual([
      'PRL-261101-BM — clôture le 1 novembre 2026 à 00h00 — factures du 31 octobre 2026' +
        ' — mutualisée : deux fois par mois + mensuel : une seule clôture, un seul lot',
    ]);
    expect(marks(fixture, 0).some((mark) => mark.dataset['pooled'] !== undefined)).toBe(false);
  });

  it('sans limite de dépôt réglée : pas de marque de dépôt', async () => {
    const base = calendar();
    const fixture = await render(
      calendar({
        rhythms: base.rhythms.map((lane) => ({
          ...lane,
          periods: lane.periods.map((period) => ({ ...period, depositDeadline: null })),
        })),
      }),
    );

    expect(marks(fixture, 0).map((mark) => mark.dataset['kind'])).toEqual([
      'closure',
      'notice',
      'collection',
    ]);
  });

  it('ne pose pas une marque hors de l’axe, mais la phrase de la période la garde', async () => {
    const fixture = await render(calendar());
    const monthly = marks(fixture, 2);

    // La clôture du 1er novembre est le bord droit d'octobre ; son avis, son
    // dépôt et son échéance tombent en novembre, hors de l'axe.
    expect(monthly.map((mark) => mark.title)).toEqual([
      'PRL-261001-M — clôture le 1 octobre 2026 à 00h00 — factures du 30 septembre 2026',
      'Avis de prélèvement le 1 octobre 2026',
      'Dépôt avant le 13 octobre 2026 à 16h00',
      'Prélèvement le 15 octobre 2026',
      'PRL-261101-BM — clôture le 1 novembre 2026 à 00h00 — factures du 31 octobre 2026' +
        ' — mutualisée : deux fois par mois + mensuel : une seule clôture, un seul lot',
    ]);
    expect(root(fixture).textContent).toContain(
      'PRL-261101-BM — clôture le 1 novembre 2026 — mutualisée : deux fois par mois + mensuel : une seule clôture, un seul lot' +
        ', avis le 1 novembre 2026, ' +
        'dépôt avant le 12 novembre 2026 à 16h00, prélèvement le 16 novembre 2026.',
    );
  });

  it('annonce la prochaine procédure de chaque rythme, ou son absence', async () => {
    const fixture = await render(calendar());
    const next = [...root(fixture).querySelectorAll('.lanes-next')].map((line) =>
      (line.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );

    expect(next).toEqual([
      'Prochaine procédure PRL-261012-H : clôture 12 octobre 2026 · dépôt avant 22 octobre 2026 16h00 · ' +
        'prélèvement 26 octobre 2026 · Ouvrir la procédure',
      'Aucun prélèvement à venir sur ce mois',
      'Prochaine procédure PRL-261001-M : clôture 1 octobre 2026 · dépôt avant 13 octobre 2026 16h00 · ' +
        'prélèvement 15 octobre 2026 · Ouvrir la procédure',
    ]);
  });

  it('ouvre la procédure de la clôture, sur son lot s’il est constitué', async () => {
    const fixture = await render(calendar());
    const links = [...root(fixture).querySelectorAll<HTMLAnchorElement>('.lanes-next a')];

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/comptabilite/procedure-de-prelevement/le1~2026-10-12?lot=b_weekly',
      '/comptabilite/procedure-de-prelevement/le1~2026-10-01',
    ]);
  });

  it('limite de dépôt non réglée : le dit, et renvoie aux réglages de l’entité', async () => {
    const base = calendar();
    const fixture = await render(
      calendar({
        rhythms: base.rhythms.map((lane) => ({
          ...lane,
          periods: lane.periods.map((period) => ({ ...period, depositDeadline: null })),
        })),
      }),
    );
    const weekly = root(fixture).querySelectorAll('.lanes-next')[0];

    expect(weekly?.textContent).toContain('clôture 12 octobre 2026 · limite de dépôt non réglée');
    expect(
      [...(weekly?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href')),
    ).toEqual([
      // Le lien arrive sur la section de la limite (2026-10-24).
      '/comptabilite/entites-juridiques/le1#limite-de-depot',
      '/comptabilite/procedure-de-prelevement/le1~2026-10-12?lot=b_weekly',
    ]);
  });

  it('place aujourd’hui au milieu de son jour, et le dit dans la légende', async () => {
    const fixture = await render(calendar());
    const today = root(fixture).querySelector<HTMLElement>('.lanes-today');

    expect(Number.parseFloat(today?.style.left ?? '')).toBeCloseTo((7.5 / 31) * 100, 5);
    expect(root(fixture).textContent).toContain('Aujourd’hui, 8 octobre 2026');
  });

  it('dit le mois, le délai réglé et la légende des marques', async () => {
    const fixture = await render(calendar({ preNotificationDays: 21 }));
    const body = root(fixture).textContent ?? '';

    expect(root(fixture).querySelector('[data-month]')?.textContent).toBe('Octobre 2026');
    expect(body).toContain('Délai de pré-notification réglé sur l’entité : 21 jours.');
    expect(body).toContain('Clôture — factures émises la veille à 23h55');
    expect(body).toContain('Avis de prélèvement (pré-notification)');
    expect(body).toContain('Limite de dépôt du fichier à la banque');
    expect(body).toContain('Prélèvement — échéance');
  });

  it('gradue le mois de sept en sept jours depuis le 1er', async () => {
    const fixture = await render(calendar());
    const weeks = [...root(fixture).querySelectorAll('.lanes-week')].map(
      (week) => week.textContent,
    );

    expect(weeks).toEqual(['8 oct.', '15 oct.', '22 oct.', '29 oct.']);
  });

  it('les flèches demandent le mois voisin, d’une année à l’autre', async () => {
    const fixture = await render(
      calendar({ month: '2026-12', startsOn: '2026-12-01', endsOn: '2027-01-01' }),
    );
    const asked: string[] = [];
    fixture.componentInstance.monthChange.subscribe((month) => asked.push(month));

    root(fixture).querySelector<HTMLButtonElement>('[data-month-next] button')?.click();
    root(fixture).querySelector<HTMLButtonElement>('[data-month-previous] button')?.click();

    expect(asked).toEqual(['2027-01', '2026-11']);
  });

  it('un autre mois que celui d’aujourd’hui : pas de trait « aujourd’hui », et « Ce mois-ci » y ramène', async () => {
    const fixture = await render(
      calendar({ month: '2026-12', startsOn: '2026-12-01', endsOn: '2027-01-01' }),
    );
    const asked: string[] = [];
    fixture.componentInstance.monthChange.subscribe((month) => asked.push(month));

    expect(root(fixture).querySelector('.lanes-today')).toBeNull();
    expect(root(fixture).textContent).not.toContain('Aujourd’hui');
    root(fixture).querySelector<HTMLButtonElement>('[data-month-today]')?.click();
    expect(asked).toEqual(['2026-10']);
  });

  it('le mois d’aujourd’hui : pas de « Ce mois-ci »', async () => {
    const fixture = await render(calendar());
    expect(root(fixture).querySelector('[data-month-today]')).toBeNull();
  });
});
