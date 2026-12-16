import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  AcceptFolieShopOrderBudgetPayload,
  FolieShopOrderBudgetView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { CURRENCIES, DRAFT, grant } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { ORDER_BUDGET, READ_VALUE, WRITE_VALUE } from '../__tests__/planning-fixture';
import { seenOf } from '../data/order-budget-words';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { OrderBudgetCard } from './order-budget-card';

const [MUGS, , BAGS] = ORDER_BUDGET.categories;

async function render(
  view: FolieShopOrderBudgetView = ORDER_BUDGET,
  granted: readonly StaffPermission[] = WRITE_VALUE,
) {
  const ofOrder = vi.fn(async () => view);
  const accept = vi.fn(
    async (_id: string, _payload: AcceptFolieShopOrderBudgetPayload, _key: string) => undefined,
  );
  const currencies = vi.fn(async () => CURRENCIES);
  const success = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: SeasonBudgetsService, useValue: { ofOrder, accept } },
      { provide: PurchasingReferencesService, useValue: { currencies } },
      { provide: NotifyService, useValue: { success } },
    ],
  });
  const fixture = TestBed.createComponent(OrderBudgetCard);
  fixture.componentRef.setInput('order', { ...DRAFT, seasonId: 'sea_1', seasonCode: 'PE27' });
  await settled(fixture);
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    ofOrder,
    accept,
    currencies,
    success,
  };
}

describe('OrderBudgetCard', () => {
  it('montre le dépassement, et l’accepte tel qu’il est montré', async () => {
    const { card, root, accept, success, ofOrder } = await render();
    expect(root.textContent).toContain('123,45');
    expect(root.textContent).toContain('JPY');
    await card.accept();
    expect(accept).toHaveBeenCalledWith('po_1', seenOf(ORDER_BUDGET), expect.any(String));
    expect(success).toHaveBeenCalledOnce();
    expect(ofOrder).toHaveBeenCalledTimes(2);
  });

  it('refusé parce que le dépassement a grandi, le remontre et prend une clé neuve', async () => {
    const { fixture, card, root, accept, ofOrder, success } = await render();
    accept.mockRejectedValueOnce(httpRefusal('Le dépassement a changé.'));
    const grown: FolieShopOrderBudgetView = {
      ...ORDER_BUDGET,
      categories: MUGS === undefined ? [] : [{ ...MUGS, overrunCents: 99_900 }],
    };
    ofOrder.mockResolvedValue(grown);
    await card.accept();
    await settled(fixture);
    expect(success).not.toHaveBeenCalled();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Le dépassement a changé.');
    expect(root.textContent).toContain('999,00');
    await card.accept();
    expect(accept.mock.calls[1]?.[1]).toEqual(seenOf(grown));
    expect(accept.mock.calls[1]?.[2]).not.toBe(accept.mock.calls[0]?.[2]);
  });

  it('un accord devenu insuffisant se redemande', async () => {
    const { root } = await render({
      ...ORDER_BUDGET,
      acceptance: { acceptedAt: '2026-12-10T10:00:00.000Z', covers: false, categories: [] },
    });
    expect(root.querySelector('[data-acceptance]')?.textContent).toContain('ne suffit plus');
    expect(root.querySelector('[data-accept]')).not.toBeNull();
  });

  it('sans le droit d’écrire, dit qui peut l’accorder', async () => {
    const { card, root, accept } = await render(ORDER_BUDGET, READ_VALUE);
    expect(root.querySelector('[data-accept]')).toBeNull();
    expect(root.querySelector('[data-ask]')).not.toBeNull();
    await card.accept();
    expect(accept).not.toHaveBeenCalled();
  });

  it('dans le budget, ne demande rien et ne lit pas les devises', async () => {
    const { root, currencies } = await render({
      ...ORDER_BUDGET,
      categories: BAGS === undefined ? [] : [BAGS],
      acceptanceNeeded: false,
    });
    expect(root.querySelector('[data-accept], [data-ask]')).toBeNull();
    expect(currencies).not.toHaveBeenCalled();
  });
});
