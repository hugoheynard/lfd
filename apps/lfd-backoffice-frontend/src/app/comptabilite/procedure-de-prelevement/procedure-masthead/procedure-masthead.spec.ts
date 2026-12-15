import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BillingRhythmsCalendarView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { BillingRhythmsService } from '../../billing-rhythms.service';
import { ProcedureMasthead } from './procedure-masthead';

function calendar(legalEntityId: string, month: string): BillingRhythmsCalendarView {
  return {
    legalEntityId,
    today: '2026-10-08',
    month,
    startsOn: `${month}-01`,
    endsOn: `${month}-28`,
    preNotificationDays: 14,
    rhythms: [
      { mode: 'weekly', followed: false, payerCount: 0, periods: [] },
      { mode: 'semimonthly', followed: false, payerCount: 0, periods: [] },
      { mode: 'monthly', followed: true, payerCount: 1, periods: [] },
    ],
  };
}

class FakeRhythms {
  readonly asked: [string, string | null][] = [];
  fails = false;

  calendar(entityId: string, month: string | null): Promise<BillingRhythmsCalendarView> {
    this.asked.push([entityId, month]);
    return this.fails
      ? Promise.reject(new Error('panne'))
      : Promise.resolve(calendar(entityId, month ?? '2026-10'));
  }
}

async function render(
  api: FakeRhythms,
  entityId: string | null,
): Promise<ComponentFixture<ProcedureMasthead>> {
  TestBed.configureTestingModule({
    imports: [ProcedureMasthead],
    providers: [provideRouter([]), { provide: BillingRhythmsService, useValue: api }],
  });
  const fixture = TestBed.createComponent(ProcedureMasthead);
  fixture.componentRef.setInput('entityId', entityId);
  await fixture.whenStable();
  return fixture;
}

const host = (fixture: ComponentFixture<ProcedureMasthead>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('la bande de tête de la procédure', () => {
  it('montre les rythmes de l’entité, et la flèche relit le mois suivant', async () => {
    const api = new FakeRhythms();
    const fixture = await render(api, 'le1');
    expect(host(fixture).querySelector('app-rhythm-lanes')).not.toBeNull();

    host(fixture)
      .querySelector<HTMLElement>('[data-month-next] button, button[data-month-next]')
      ?.click();
    await fixture.whenStable();

    expect(api.asked).toEqual([
      ['le1', null],
      ['le1', '2026-11'],
    ]);
  });

  it('sans entité, garde son titre et ne lit rien', async () => {
    const api = new FakeRhythms();
    const fixture = await render(api, null);
    expect(host(fixture).querySelector('h1')?.textContent).toContain('Procédure de prélèvement');
    expect(api.asked).toEqual([]);
  });

  it('des rythmes illisibles se disent dans la bande', async () => {
    const api = new FakeRhythms();
    api.fails = true;
    const fixture = await render(api, 'le1');
    expect(host(fixture).querySelector('[data-rhythms-error]')).not.toBeNull();
    expect(host(fixture).querySelector('h1')).not.toBeNull();
  });
});
