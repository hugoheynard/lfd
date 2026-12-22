import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { plain, refundDue, refundTracking, refundWish } from '../__tests__/refund-fixtures';
import { RefundsService } from '../data/refunds.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { RefundWishesCard } from '../refund-wishes-card/refund-wishes-card';
import { EventRefundsPage } from './event-refunds-page';

const READ: readonly StaffPermission[] = ['folie_event_refunds:read'];

async function render(granted: readonly StaffPermission[], failing = false) {
  const one = vi.fn(async (_id: string) => event());
  if (failing) {
    one.mockRejectedValueOnce(refusal('Panne.'));
  }
  const refunds = {
    tracking: vi.fn(async (_id: string) => refundTracking()),
    wishes: vi.fn(async (_id: string) => [refundWish('w_1')]),
    due: vi.fn(async (_id: string) => [refundDue()]),
  };
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: TicketedEventsService, useValue: { one } },
      { provide: RefundsService, useValue: refunds },
      { provide: FoldPanelHostService, useValue: { open: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(EventRefundsPage);
  fixture.componentRef.setInput('id', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  return { fixture, root: fixture.nativeElement as HTMLElement, redraw, one, refunds };
}

describe('EventRefundsPage', () => {
  it('avec le droit du programme, dit de quel événement il s’agit', async () => {
    const { root, one } = await render([...READ, 'folie_event_programme:read']);
    expect(one).toHaveBeenCalledExactlyOnceWith('ev_1');
    expect(plain(root.querySelector('[data-subject]'))).toBe('Soirée · EV-0001');
    expect(root.querySelector('fold-back-link a')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_1',
    );
  });

  it('sans ce droit, ne lit pas l’événement et marche quand même', async () => {
    const { root, one, refunds } = await render(READ);
    expect(one).not.toHaveBeenCalled();
    expect(root.querySelector('[data-progress]')).not.toBeNull();
    expect(root.querySelectorAll('[data-wish]')).toHaveLength(1);
    expect(root.querySelector('[data-missing-right]')).not.toBeNull();
    expect(refunds.due).not.toHaveBeenCalled();
  });

  it('un titre illisible ne retient pas les cartes', async () => {
    const { root } = await render([...READ, 'folie_event_programme:read'], true);
    expect(root.querySelectorAll('[data-wish]')).toHaveLength(1);
  });

  it('donne à chaque geste son droit', async () => {
    const { root } = await render([
      ...READ,
      'folie_event_guests:read',
      'folie_event_refunds:write',
    ]);
    expect(root.querySelector('[data-validate]')).not.toBeNull();
    expect(root.querySelector('[data-refund]')).not.toBeNull();
    expect(root.querySelector('[data-by-hand]')).toBeNull();
  });

  it('un geste dans une carte fait relire les trois', async () => {
    const { fixture, redraw, refunds } = await render([...READ, 'folie_event_guests:read']);
    fixture.debugElement
      .query(By.directive(RefundWishesCard))
      .triggerEventHandler('changed', undefined);
    await redraw();
    expect(refunds.tracking).toHaveBeenCalledTimes(2);
    expect(refunds.wishes).toHaveBeenCalledTimes(2);
    expect(refunds.due).toHaveBeenCalledTimes(2);
  });
});
