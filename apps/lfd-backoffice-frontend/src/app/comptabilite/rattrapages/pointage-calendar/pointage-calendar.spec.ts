import { TestBed } from '@angular/core/testing';
import type { PointageDayStatusView, UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { dayTitle, monthWeeks, PointageCalendar, shiftMonth, tonesOf } from './pointage-calendar';

function status(payers: PointageDayStatusView['payers']): PointageDayStatusView {
  const orderCount = payers.reduce((total, payer) => total + payer.orderCount, 0);
  const pointedCount = payers.reduce((total, payer) => total + payer.pointedCount, 0);
  return {
    day: '2026-11-04',
    orderCount,
    pointedCount,
    status: orderCount === pointedCount ? 'pointed' : 'to_point',
    payers,
  };
}

const CAFE = { payerCompanyId: 'cafe', payerName: 'SARL Café', payerTradeName: 'Café des Arts' };
const HOTEL = { payerCompanyId: 'hotel', payerName: 'SAS Hôtel', payerTradeName: null };

function unconfirmed(companyName: string, serviceDay = '2026-11-04'): UnconfirmedDeliveryView {
  return {
    orderId: `o_${companyName}`,
    orderNumber: 'CMD-1',
    companyId: companyName,
    companyName,
    companyTradeName: '',
    parentCompanyName: null,
    serviceDay,
    fulfillmentMethod: 'pickup',
    everOnRound: false,
    proposalPendingSince: null,
    totalHtCents: 100,
    awaitingRemainder: false,
    remainderPlannedOn: null,
  };
}

describe('tonesOf — les deux moitiés d’une case', () => {
  const day = status([
    { ...CAFE, orderCount: 1, pointedCount: 1 },
    { ...HOTEL, orderCount: 2, pointedCount: 0 },
  ]);

  it('sans recherche : tous les clients — un bon non pointé rend le bas rouge', () => {
    expect(tonesOf(day, [], '')).toEqual({ handover: 'done', pointage: 'todo' });
  });

  it('une recherche ne colore que ses clients', () => {
    expect(tonesOf(day, [], 'café')).toEqual({ handover: 'done', pointage: 'done' });
    expect(tonesOf(day, [], 'hôtel')).toEqual({ handover: 'done', pointage: 'todo' });
    expect(tonesOf(day, [], 'boulangerie')).toEqual({ handover: 'none', pointage: 'none' });
  });

  it('un geste manquant rend le haut rouge, même sans bon reçu', () => {
    expect(tonesOf(undefined, [unconfirmed('SAS Hôtel')], '')).toEqual({
      handover: 'todo',
      pointage: 'none',
    });
    expect(tonesOf(day, [unconfirmed('SAS Hôtel')], 'café').handover).toBe('done');
  });

  it('un jour sans rien reste neutre', () => {
    expect(tonesOf(undefined, [], '')).toEqual({ handover: 'none', pointage: 'none' });
  });
});

describe('la grille du mois', () => {
  it('commence le lundi : décembre 2026 s’ouvre un mardi', () => {
    const weeks = monthWeeks('2026-12');
    expect(weeks[0]?.[0]).toBeNull();
    expect(weeks[0]?.[1]?.date).toBe('2026-12-01');
    expect(weeks.flat().filter((cell) => cell !== null)).toHaveLength(31);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('change de mois et d’année', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('écrit le jour en toutes lettres', () => {
    expect(dayTitle('2026-12-02')).toBe('Mercredi 2 décembre 2026');
  });
});

describe('PointageCalendar', () => {
  async function render(failing = false) {
    const months: string[] = [];
    TestBed.configureTestingModule({
      imports: [PointageCalendar],
      providers: [
        {
          provide: AccountingAdjustmentsService,
          useValue: {
            pointageMonth: (_entityId: string, month: string) => {
              months.push(month);
              return failing
                ? Promise.reject(new Error('panne'))
                : Promise.resolve({
                    entityId: 'le_1',
                    month,
                    days: [status([{ ...CAFE, orderCount: 1, pointedCount: 1 }])],
                    truncated: false,
                  });
            },
            unconfirmedDeliveries: () =>
              Promise.resolve({
                before: '2026-11-30',
                orders: [unconfirmed('SAS Hôtel', '2026-11-05')],
              }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(PointageCalendar);
    fixture.componentRef.setInput('entityId', 'le_1');
    fixture.componentRef.setInput('day', '2026-11-30');
    const emitted: string[] = [];
    fixture.componentInstance.dayChange.subscribe((day) => emitted.push(day));
    fixture.detectChanges();
    // Les deux lectures du mois se résolvent en plusieurs tours : on attend qu'elles aient peint.
    for (let turn = 0; turn < 3; turn += 1) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
    return { fixture, months, emitted, host: fixture.nativeElement as HTMLElement };
  }

  it('lit le mois une fois, colore les deux moitiés, et ouvre le jour cliqué', async () => {
    const { months, emitted, host } = await render();
    expect(months).toEqual(['2026-11']);
    const pointed = host.querySelector<HTMLElement>('[data-day="2026-11-04"]');
    expect(pointed?.getAttribute('data-pointage-tone')).toBe('done');
    expect(pointed?.getAttribute('data-handover-tone')).toBe('done');
    expect(pointed?.getAttribute('aria-label')).toContain('entièrement pointé');
    const missing = host.querySelector<HTMLElement>('[data-day="2026-11-05"]');
    expect(missing?.getAttribute('data-handover-tone')).toBe('todo');
    pointed?.click();
    expect(emitted).toEqual(['2026-11-04']);
  });

  it('la recherche recolore sans relire le mois', async () => {
    const { fixture, months, host } = await render();
    fixture.componentRef.setInput('search', 'hôtel');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(months).toEqual(['2026-11']);
    expect(host.querySelector('[data-day="2026-11-04"]')?.getAttribute('data-pointage-tone')).toBe(
      'none',
    );
  });

  it('les flèches changent de mois et relisent', async () => {
    const { fixture, months, host } = await render();
    host.querySelector<HTMLButtonElement>('[data-month-next] button')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(months).toEqual(['2026-11', '2026-12']);
  });

  it('une lecture en échec laisse les cases neutres et le dit', async () => {
    const { host } = await render(true);
    expect(host.querySelector('[data-day="2026-11-04"]')?.getAttribute('data-pointage-tone')).toBe(
      'none',
    );
    expect(host.querySelector('[data-calendar-error]')?.textContent).toContain('illisible');
  });
});
