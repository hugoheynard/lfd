import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  RetailSaleRetryView,
  RetailSalesStateView,
  StaffPermission,
  UnrecordedRetailSaleView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { RetailSalesService } from '../../retail-sales.service';
import { RetailSalesPanel } from './retail-sales-panel';

const SALE: UnrecordedRetailSaleView = {
  orderId: 'o_1',
  orderNumber: 'CMD-001',
  reason: 'refund_pending',
  message: 'Un remboursement de la commande CMD-001 est en cours.',
  // Jamais comparé à l'horloge.
  reportedAt: '2030-03-12T08:10:00.000Z',
};
const STATE: RetailSalesStateView = {
  entities: [
    {
      legalEntityId: 'le1',
      name: 'La Folie Douce',
      startsOn: null,
      startLocked: false,
      hasLedgerExport: false,
    },
  ],
  unrecorded: [SALE],
};
const WRITE: readonly StaffPermission[] = ['b2b_accounting:write', 'company_finance:write'];

interface World {
  readonly fixture: ComponentFixture<RetailSalesPanel>;
  readonly retried: { readonly orderId: string; readonly key: string }[];
  readonly said: string[];
  readonly reads: () => number;
  readonly changes: () => number;
}

/** `states[i]` répond à la i-ème lecture, la dernière aux suivantes. */
async function mount(
  states: readonly (RetailSalesStateView | Error)[],
  outcome: RetailSaleRetryView | HttpErrorResponse = { outcome: 'recorded', message: null },
  permissions: readonly StaffPermission[] = WRITE,
): Promise<World> {
  const retried: { orderId: string; key: string }[] = [];
  const said: string[] = [];
  let reads = 0;
  let changes = 0;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => permissions.includes(permission) },
      },
      {
        provide: RetailSalesService,
        useValue: {
          state: () => {
            const answer = states[Math.min(reads, states.length - 1)] ?? new Error('vide');
            reads += 1;
            return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
          },
          retry: (orderId: string, key: string) => {
            retried.push({ orderId, key });
            return outcome instanceof HttpErrorResponse
              ? Promise.reject(outcome)
              : Promise.resolve(outcome);
          },
        } satisfies Pick<RetailSalesService, 'state' | 'retry'>,
      },
      {
        provide: NotifyService,
        useValue: {
          success: (message: string) => said.push(message),
          info: (message: string) => said.push(message),
          error: (error: HttpErrorResponse) =>
            said.push((error.error as { message: string }).message),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(RetailSalesPanel);
  fixture.componentInstance.changed.subscribe(() => (changes += 1));
  await fixture.whenStable();
  return { fixture, retried, said, reads: () => reads, changes: () => changes };
}

const host = (world: World): HTMLElement => world.fixture.nativeElement as HTMLElement;

async function retry(world: World): Promise<void> {
  host(world).querySelector<HTMLButtonElement>('[data-retail-retry="o_1"]')?.click();
  await world.fixture.whenStable();
}

describe('RetailSalesPanel', () => {
  it('montre chaque société, et rien des ventes à reprendre quand il n’y en a pas', async () => {
    const world = await mount([{ ...STATE, unrecorded: [] }]);

    expect(host(world).textContent).toContain('Ventes aux particuliers');
    expect(host(world).querySelector('[data-retail-start="le1"]')).not.toBeNull();
    expect(host(world).querySelector('[data-retail-unrecorded]')).toBeNull();
  });

  it('ne rend rien sans société ni vente à reprendre', async () => {
    const world = await mount([{ entities: [], unrecorded: [] }]);
    expect(host(world).querySelector('[data-retail-sales]')).toBeNull();
  });

  it('une vente à reprendre : lien vers la commande, message de l’API tel quel', async () => {
    const world = await mount([STATE]);
    const link = host(world).querySelector('[data-retail-unrecorded] a');

    expect(link?.textContent).toBe('CMD-001');
    expect(link?.getAttribute('href')).toBe('/commandes/o_1');
    expect(host(world).textContent).toContain(SALE.message);
  });

  it('« Réessayer » annonce la vente enregistrée, relit la liste et prévient la barre', async () => {
    const world = await mount([STATE, { ...STATE, unrecorded: [] }]);
    await retry(world);

    expect(world.retried.map(({ orderId }) => orderId)).toEqual(['o_1']);
    expect(world.retried[0]?.key).not.toBe('');
    expect(world.said).toEqual(['CMD-001 : vente enregistrée.']);
    expect(world.reads()).toBe(2);
    expect(world.changes()).toBe(1);
    expect(host(world).querySelector('[data-retail-unrecorded]')).toBeNull();
  });

  it.each([
    ['up_to_date', null, 'CMD-001 : vente à jour.', 1],
    ['waiting', 'Pas payée.', 'CMD-001 : pas encore de vente. Pas payée.', 0],
    ['not_a_sale', 'Rien livré.', 'CMD-001 : rien à enregistrer. Rien livré.', 0],
    ['unrecorded', 'À voir.', 'CMD-001 : toujours à reprendre. À voir.', 0],
  ] as const)('dit l’issue « %s »', async (outcome, message, said, changes) => {
    const world = await mount([STATE], { outcome, message });
    await retry(world);

    expect(world.said).toEqual([said]);
    expect(world.reads()).toBe(2);
    expect(world.changes()).toBe(changes);
  });

  it('un refus de l’API s’affiche tel quel, et le réessai garde sa clé', async () => {
    const refusal = new HttpErrorResponse({
      status: 404,
      error: { message: 'Recharger la page.' },
    });
    const world = await mount([STATE], refusal);
    await retry(world);
    await retry(world);

    expect(world.said).toEqual(['Recharger la page.', 'Recharger la page.']);
    expect(world.retried[0]?.key).toBe(world.retried[1]?.key);
    expect(world.changes()).toBe(0);
  });

  it('sans écriture en comptabilité : pas de bouton, et le droit qu’il faut', async () => {
    const world = await mount([STATE], undefined, ['company_finance:write']);

    expect(host(world).querySelector('[data-retail-retry]')).toBeNull();
    expect(host(world).textContent).toContain("droit d'écriture sur Comptabilité");
  });

  it('dit un échec de lecture, et relit au clic', async () => {
    const world = await mount([new Error('panne'), STATE]);
    const callout = host(world).querySelector('[data-retail-sales-error]');
    expect(callout).not.toBeNull();

    callout?.querySelector('button')?.click();
    await world.fixture.whenStable();
    expect(host(world).querySelector('[data-retail-sales-error]')).toBeNull();
    expect(host(world).textContent).toContain('CMD-001');
  });
});
