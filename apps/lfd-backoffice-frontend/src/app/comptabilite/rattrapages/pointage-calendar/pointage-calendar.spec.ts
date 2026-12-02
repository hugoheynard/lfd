import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { dayTitle, PointageCalendar } from './pointage-calendar';

/**
 * Le jour ouvert, ses flèches et son calendrier : une lecture par mois, un
 * clic sur un jour l'ouvre, les flèches passent à la veille et au lendemain,
 * un échec de lecture laisse le calendrier neutre et le dit.
 */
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
                    days: [
                      { day: '2026-11-04', orderCount: 1, pointedCount: 0, status: 'to_point' },
                    ],
                    truncated: false,
                  });
            },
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
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, months, emitted, host: fixture.nativeElement as HTMLElement };
  }

  it('lit le mois une fois, colore ses jours, et ouvre le jour cliqué', async () => {
    const { months, emitted, host } = await render();
    expect(months).toEqual(['2026-11']);
    const cell = host.querySelector<HTMLElement>('[data-day="2026-11-04"]');
    expect(cell?.getAttribute('data-day-tone')).toBe('to-point');
    cell?.click();
    expect(emitted).toEqual(['2026-11-04']);
  });

  it('les flèches passent à la veille et au lendemain, d’un mois à l’autre', async () => {
    const { emitted, host } = await render();
    host.querySelector<HTMLButtonElement>('[data-day-next] button')?.click();
    host.querySelector<HTMLButtonElement>('[data-day-previous] button')?.click();
    expect(emitted).toEqual(['2026-12-01', '2026-11-29']);
  });

  it('une lecture en échec laisse les jours neutres et le dit', async () => {
    const { host } = await render(true);
    expect(host.querySelector('[data-day="2026-11-04"]')?.getAttribute('data-day-tone')).toBe(
      'none',
    );
    expect(host.querySelector('[data-calendar-error]')?.textContent).toContain('illisible');
  });

  it('écrit le jour en toutes lettres', () => {
    expect(dayTitle('2026-12-02')).toBe('Mercredi 2 décembre 2026');
  });
});
