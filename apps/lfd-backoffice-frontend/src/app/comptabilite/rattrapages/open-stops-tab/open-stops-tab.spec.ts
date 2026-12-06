import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OpenStopsView, OpenStopView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { StopAdjustmentDialog } from '../../../commandes/rattrapages/stop-adjustment-dialog/stop-adjustment-dialog';
import { OpenStopsTab } from './open-stops-tab';

/**
 * Ce que ces cas tiennent : la liste dit la tournée et son jour, le départ,
 * la commande, le client, l'adresse et une commande déjà retirée ; le vide le
 * dit en clair ; une lecture refusée propose « Réessayer » ; sans `:write`,
 * aucun geste ; un arrêt constaté sort de la liste et un toast le dit ; la
 * page suivante se demande au serveur.
 */

// Des jours et des instants seulement affichés : aucun n'est comparé à l'horloge.
const stop = (over: Partial<OpenStopView> = {}): OpenStopView => ({
  stopId: 'stop_1',
  roundId: 'round_1',
  vehicleName: 'Kangoo',
  passage: 2,
  serviceDay: '2026-11-28',
  departedAt: '2026-11-28T06:12:00.000Z',
  returnedAt: null,
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  customerLabel: 'Café des Arts',
  address: '12 rue du Test, 73150 Val d’Isère',
  orderState: 'open',
  ...over,
});

const READER: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'];
const WRITER: readonly StaffPermission[] = [...READER, 'b2b_accounting_adjustments:write'];

interface Setup {
  /** Les pages rendues, dans l'ordre des lectures ; `'fail'` refuse toute lecture. */
  readonly views: readonly Partial<OpenStopsView>[] | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly dialogOutcome?: boolean | undefined;
}

async function render(setup: Setup) {
  const toasts: string[] = [];
  const opened: { component: unknown; data: unknown }[] = [];
  const reads: { page: number; pageSize: number }[] = [];
  TestBed.configureTestingModule({
    imports: [OpenStopsTab],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          openStops: (page: number, pageSize: number): Promise<OpenStopsView> => {
            if (setup.views === 'fail') {
              return Promise.reject(new Error('down'));
            }
            const view = setup.views[Math.min(reads.length, setup.views.length - 1)] ?? {};
            reads.push({ page, pageSize });
            const stops = view.stops ?? [];
            return Promise.resolve({
              before: '2026-11-29',
              stops,
              total: view.total ?? stops.length,
              page: view.page ?? page,
              pageSize,
            });
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => setup.permissions.includes(p) },
      },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => toasts.push(message), error: () => undefined },
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: { data: unknown }) => {
            opened.push({ component, data: options.data });
            return { closed: Promise.resolve(setup.dialogOutcome) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(OpenStopsTab);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement, toasts, opened, reads };
}

describe('OpenStopsTab', () => {
  it('liste la tournée et son jour, le départ, la commande, le client et l’adresse', async () => {
    const { page, reads } = await render({ views: [{ stops: [stop()] }], permissions: READER });

    const text = page.textContent ?? '';
    expect(text).toContain('Kangoo · passage 2 — 28 nov. 2026');
    expect(text).toContain('7 h 12');
    expect(text).toContain('CMD-2026-0042');
    expect(text).toContain('Café des Arts');
    expect(text).toContain('12 rue du Test, 73150 Val d’Isère');
    expect(page.querySelector('a[href="/commandes/ord_1"]')).not.toBeNull();
    expect(reads).toEqual([{ page: 1, pageSize: 50 }]);
  });

  it('un départ la veille du jour de tournée se dit avec son jour', async () => {
    const { page } = await render({
      views: [{ stops: [stop({ departedAt: '2026-11-27T21:40:00.000Z' })] }],
      permissions: READER,
    });

    expect(page.textContent).toContain('27 nov. 2026, 22 h 40');
  });

  it('une commande déjà retirée au comptoir le dit sur sa ligne', async () => {
    const { page } = await render({
      views: [
        {
          stops: [stop(), stop({ stopId: 'stop_2', orderId: 'ord_2', orderState: 'handed_over' })],
        },
      ],
      permissions: READER,
    });

    expect(page.querySelector('[data-open-stop-state="stop_1"]')).toBeNull();
    expect(page.querySelector('[data-open-stop-state="stop_2"]')?.textContent).toContain(
      'Déjà retirée au comptoir',
    );
  });

  it('le vide le dit en clair', async () => {
    const { page } = await render({ views: [{ stops: [] }], permissions: READER });

    expect(page.textContent).toContain('Aucun arrêt ouvert');
    expect(page.querySelector('[data-open-stops]')).toBeNull();
  });

  it('une lecture refusée se dit, avec « Réessayer »', async () => {
    const { page } = await render({ views: 'fail', permissions: READER });

    expect(page.textContent).toContain('Impossible de lire les arrêts ouverts');
    expect(page.textContent).toContain('Réessayer');
  });

  it('sans le droit d’écrire, aucun bouton « Constater l’arrêt »', async () => {
    const { page } = await render({ views: [{ stops: [stop()] }], permissions: READER });

    expect(page.querySelector('[data-resolve-stop]')).toBeNull();
  });

  it('avec le droit, le bouton ouvre le dialogue ; au succès la ligne sort et un toast le dit', async () => {
    const { fixture, page, toasts, opened } = await render({
      views: [{ stops: [stop()] }, { stops: [] }],
      permissions: WRITER,
      dialogOutcome: true,
    });

    page.querySelector<HTMLButtonElement>('[data-resolve-stop="stop_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(opened).toEqual([{ component: StopAdjustmentDialog, data: { stop: stop() } }]);
    expect(toasts).toEqual(['Arrêt de la commande CMD-2026-0042 constaté.']);
    expect(page.textContent).toContain('Aucun arrêt ouvert');
  });

  it('un dialogue fermé sans constater laisse la ligne', async () => {
    const { fixture, page, toasts } = await render({
      views: [{ stops: [stop()] }],
      permissions: WRITER,
      dialogOutcome: undefined,
    });

    page.querySelector<HTMLButtonElement>('[data-resolve-stop="stop_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toasts).toEqual([]);
    expect(page.textContent).toContain('CMD-2026-0042');
  });

  it('au-delà d’une page, le paginateur demande la suivante au serveur', async () => {
    const { fixture, page, reads } = await render({
      views: [
        { stops: [stop()], total: 120, page: 1 },
        { stops: [stop({ stopId: 'stop_51', orderNumber: 'CMD-2026-0099' })], total: 120, page: 2 },
      ],
      permissions: READER,
    });

    const next = page.querySelector<HTMLButtonElement>(
      'fold-paginator button[aria-label="Page suivante"]',
    );
    expect(next).not.toBeNull();
    next?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(reads).toEqual([
      { page: 1, pageSize: 50 },
      { page: 2, pageSize: 50 },
    ]);
    expect(page.textContent).toContain('CMD-2026-0099');
  });

  it('la dernière page vidée par un constat recule d’une page', async () => {
    const { fixture, page, reads } = await render({
      views: [
        { stops: [stop()], total: 51, page: 2 },
        { stops: [], total: 50, page: 2 },
        { stops: [stop({ stopId: 'stop_9', orderNumber: 'CMD-2026-0009' })], total: 50, page: 1 },
      ],
      permissions: WRITER,
      dialogOutcome: true,
    });

    page.querySelector<HTMLButtonElement>('[data-resolve-stop="stop_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(reads.map((read) => read.page)).toEqual([1, 2, 1]);
    expect(page.textContent).toContain('CMD-2026-0009');
  });
});
