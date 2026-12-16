import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import type { CollectionProcedureRowView } from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { procedureRow } from '../../__tests__/collection-procedure-fixture';
import { CollectionProcedureService } from '../../collection-procedure.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { ProcedureOverviewPage } from './procedure-overview-page';

const LATER = procedureRow({
  id: 'le1~2027-01-01',
  closureDay: '2027-01-01',
  phase: 'upcoming',
  batches: [],
});
const NEXT = procedureRow({
  id: 'le1~2026-12-01',
  closureDay: '2026-12-01',
  phase: 'upcoming',
  batches: [],
  orderCount: 12,
});

let rows: readonly CollectionProcedureRowView[];
let depositCutoff: object | null;
let navigations: unknown[][];

async function render(
  query: Record<string, string> = {},
): Promise<ComponentFixture<ProcedureOverviewPage>> {
  TestBed.configureTestingModule({
    imports: [ProcedureOverviewPage],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
      {
        provide: CollectionProcedureService,
        useValue: {
          list: () => Promise.resolve({ rows }),
          blockedRevenue: () => Promise.reject(new Error('hors sujet')),
        },
      },
      {
        provide: LegalEntitiesService,
        useValue: {
          list: () =>
            Promise.resolve([
              { id: 'le1', name: 'La Folie Douce', archivedAt: null, depositCutoff },
            ]),
        },
      },
    ],
  });
  TestBed.inject(Router).navigate = (...args: unknown[]): Promise<boolean> => {
    navigations.push(args);
    return Promise.resolve(true);
  };
  const fixture = TestBed.createComponent(ProcedureOverviewPage);
  await fixture.whenStable();
  return fixture;
}

const root = (fixture: ComponentFixture<ProcedureOverviewPage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

beforeEach(() => {
  rows = [LATER, NEXT];
  depositCutoff = { businessDaysBefore: 1, time: '16:00' };
  navigations = [];
});

describe('l’accueil du prélèvement', () => {
  it('montre la clôture à venir la plus proche, et elle seule', async () => {
    const card = root(await render()).querySelector('[data-next-closure]');
    expect(card?.textContent).toContain('12 commandes');
    expect(card?.querySelector('[data-open-closure]')?.getAttribute('href')).toContain(
      '2026-12-01',
    );
  });

  it('« À faire » en tête : la procédure la plus urgente, son geste et sa limite', async () => {
    rows = [procedureRow({ warnings: [{ code: 'deadline_passed', count: null }] }), NEXT];
    const callout = root(await render()).querySelector('[data-next-action]');
    expect(callout?.textContent).toContain('Déposer le fichier avant le');
    expect(callout?.textContent).toContain('la limite est dépassée');
    expect(callout?.querySelector('[data-open-next]')?.getAttribute('href')).toContain(
      '2026-11-01',
    );
  });

  /** Régression : elle se disait « Rien à prélever » et ne remontait pas (2026-12-16). */
  it('des factures pas encore émises passent avant les étapes de la banque', async () => {
    rows = [
      procedureRow({ warnings: [{ code: 'deadline_passed', count: null }] }),
      procedureRow({ id: 'le1~2026-11-16', batches: [], orderCount: 15, invoicesToIssue: 1 }),
      NEXT,
    ];
    const callout = root(await render()).querySelector('[data-next-action]');
    expect(callout?.textContent).toContain('Émettre la facture');
    expect(callout?.querySelector('[data-open-next]')?.getAttribute('href')).toContain(
      '2026-11-16',
    );
  });

  it('rien à faire : aucun bandeau', async () => {
    expect(root(await render()).querySelector('[data-next-action]')).toBeNull();
  });

  it('limite de dépôt non réglée : l’avertissement et le lien vers l’entité', async () => {
    depositCutoff = null;
    const callout = root(await render()).querySelector('[data-cutoff-missing]');
    expect(callout?.querySelector('a')?.getAttribute('href')).toBe(
      '/finance/entites-juridiques/le1#limite-de-depot',
    );
  });

  it('une ancienne adresse `?lot=` passe par la table, qui mène au lot', async () => {
    await render({ entite: 'le1', lot: 'b1' });
    expect(navigations).toEqual(
      [['/comptabilite/clotures']].map((path) => [
        path,
        { queryParamsHandling: 'preserve', replaceUrl: true },
      ]),
    );
  });
});
