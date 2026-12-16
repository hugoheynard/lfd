import type { DebugElement } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FoldPanelHostService, type FoldViewToggleComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { DirectDebitBlockView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { DirectDebitBlocksService } from '../direct-debit-blocks.service';
import { BlocagesPrelevementPage } from './blocages-prelevement-page';

/**
 * Ce que ces cas tiennent, et que ni `tsc` ni le build ne disent :
 *
 * - les bloqués sont en tête, avec leur raison et leur auteur ;
 * - un panneau annulé ou un refus ramène l'interrupteur à l'état réel ;
 * - sans `b2b_deferred_payment_block:write`, aucun geste ne s'affiche — même
 *   avec `b2b_accounting:write` ;
 * - un refus du serveur s'affiche avec SES mots, et la liste reste à l'écran.
 */

function row(over: Partial<DirectDebitBlockView> = {}): DirectDebitBlockView {
  return {
    companyId: 'c1',
    reference: 'C-AAA111',
    raisonSociale: 'Boulangerie du Lac SAS',
    enseigne: 'Le Lac',
    block: null,
    ...over,
  };
}

const BLOCKED = row({
  companyId: 'c2',
  reference: 'C-BBB222',
  raisonSociale: 'Café des Alpes SARL',
  enseigne: '',
  block: {
    blockedAt: '2026-09-20T09:00:00.000Z',
    blockedBy: { name: 'Camille Martin', role: 'Comptable' },
    reason: 'Deux rejets de prélèvement',
  },
});

class FakeApi {
  rows: readonly DirectDebitBlockView[] = [row(), BLOCKED];
  unblocked: string[] = [];
  refuse: unknown = null;

  list(): Promise<readonly DirectDebitBlockView[]> {
    return Promise.resolve(this.rows);
  }

  unblock(companyId: string): Promise<void> {
    if (this.refuse !== null) {
      return Promise.reject(this.refuse);
    }
    this.unblocked.push(companyId);
    this.rows = this.rows.map((r) => (r.companyId === companyId ? { ...r, block: null } : r));
    return Promise.resolve();
  }
}

interface Opened {
  readonly data: unknown;
}

async function render(
  api: FakeApi,
  permissions: readonly StaffPermission[] = [
    'b2b_accounting:read',
    'b2b_deferred_payment_block:write',
  ],
  opened: Opened[] = [],
  answer: boolean | undefined = undefined,
): Promise<ComponentFixture<BlocagesPrelevementPage>> {
  TestBed.configureTestingModule({
    imports: [BlocagesPrelevementPage],
    providers: [
      { provide: DirectDebitBlocksService, useValue: api },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_component: unknown, config: { data: unknown }) => {
            opened.push({ data: config.data });
            return { closed: Promise.resolve(answer) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(BlocagesPrelevementPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<BlocagesPrelevementPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

function toggles(fixture: ComponentFixture<BlocagesPrelevementPage>): DebugElement[] {
  return fixture.debugElement.queryAll(By.css('fold-view-toggle'));
}

/** La position de l'interrupteur d'un client, telle que le gabarit la lui donne. */
function position(fixture: ComponentFixture<BlocagesPrelevementPage>, companyId: string): unknown {
  const toggle = fixture.debugElement.query(By.css(`[data-means="${companyId}"]`));
  return (toggle.componentInstance as FoldViewToggleComponent).value();
}

function choose(
  fixture: ComponentFixture<BlocagesPrelevementPage>,
  companyId: string,
  label: 'Prélèvement' | 'Carte',
): void {
  const host = (fixture.nativeElement as HTMLElement).querySelector(`[data-means="${companyId}"]`);
  [...(host?.querySelectorAll<HTMLElement>('button') ?? [])]
    .find((button) => button.textContent?.trim() === label)
    ?.click();
}

async function settle(fixture: ComponentFixture<BlocagesPrelevementPage>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('BlocagesPrelevementPage', () => {
  it('montre les bloqués en tête, avec leur raison, leur jour et leur auteur', async () => {
    const fixture = await render(new FakeApi());
    const body = text(fixture);

    expect(body.indexOf('Café des Alpes SARL')).toBeLessThan(body.indexOf('Le Lac'));
    expect(body).toContain('1 bloqué sur 2 clients');
    expect(body).toContain('Deux rejets de prélèvement');
    expect(body).toContain('par Camille Martin');
    expect(position(fixture, 'c1')).toBe('debit');
    expect(position(fixture, 'c2')).toBe('card');
  });

  it('sans droit d’écriture, des badges et aucun interrupteur', async () => {
    const fixture = await render(new FakeApi(), ['b2b_accounting:read']);

    expect(toggles(fixture)).toHaveLength(0);
    expect(text(fixture)).toContain('Carte');
  });

  it('`b2b_accounting:write` ne suffit pas : le geste a son propre droit', async () => {
    const fixture = await render(new FakeApi(), ['b2b_accounting:read', 'b2b_accounting:write']);

    expect(toggles(fixture)).toHaveLength(0);
  });

  it('« Carte » ouvre le panneau de la raison, puis relit la liste', async () => {
    const api = new FakeApi();
    const opened: Opened[] = [];
    const fixture = await render(api, undefined, opened, true);
    api.rows = [
      row({
        block: {
          blockedAt: '2026-09-25T08:00:00.000Z',
          blockedBy: null,
          reason: 'Mandat contesté',
        },
      }),
      BLOCKED,
    ];

    choose(fixture, 'c1', 'Carte');
    await settle(fixture);

    expect(opened).toEqual([{ data: { companyId: 'c1', companyName: 'Le Lac' } }]);
    expect(text(fixture)).toContain('Mandat contesté');
    expect(position(fixture, 'c1')).toBe('card');
  });

  it('un panneau annulé ramène l’interrupteur sur « Prélèvement »', async () => {
    const opened: Opened[] = [];
    const fixture = await render(new FakeApi(), undefined, opened, undefined);

    choose(fixture, 'c1', 'Carte');
    await settle(fixture);

    expect(opened).toHaveLength(1);
    expect(position(fixture, 'c1')).toBe('debit');
  });

  it('« Prélèvement » débloque, une seule fois', async () => {
    const api = new FakeApi();
    const fixture = await render(api);

    choose(fixture, 'c2', 'Prélèvement');
    await settle(fixture);

    expect(api.unblocked).toEqual(['c2']);
    expect(text(fixture)).toContain('Aucun prélèvement bloqué sur 2 clients');
  });

  it('un refus du serveur s’affiche avec ses mots, et l’interrupteur revient', async () => {
    const api = new FakeApi();
    api.refuse = {
      status: 409,
      error: { message: "Le prélèvement de ce client n'est pas bloqué." },
    };
    const fixture = await render(api);

    choose(fixture, 'c2', 'Prélèvement');
    await settle(fixture);

    expect(text(fixture)).toContain("Le prélèvement de ce client n'est pas bloqué.");
    expect(position(fixture, 'c2')).toBe('card');
  });
});
