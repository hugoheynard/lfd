import { TestBed } from '@angular/core/testing';
import type { FolieEventReportView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { report } from '../__tests__/report-fixtures';
import { ReportTicketsCard } from './report-tickets-card';

async function render(change: Partial<FolieEventReportView['tickets']> = {}) {
  const fixture = TestBed.createComponent(ReportTicketsCard);
  fixture.componentRef.setInput('tickets', { ...report().tickets, ...change });
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const cells = (row: Element) =>
  [...row.querySelectorAll('th, td')].map((cell) => cell.textContent?.replace(/\s/gu, ' ').trim());

describe('ReportTicketsCard', () => {
  it('une ligne par origine : émis, valables, entrés, annulés, valeur', async () => {
    const root = await render();
    expect([...root.querySelectorAll('tbody tr')].map(cells)).toEqual([
      ['Vendus', '10', '9', '6', '1', '135,00 €'],
      ['Offerts', '2', '2', '1', '0', '30,00 €'],
      ['Gratuits', '4', '4', '3', '0', '0,00 €'],
    ]);
  });

  it('dit les réémis et les remboursés à part, et seulement s’il y en a', async () => {
    const some = await render({ reissued: 3, refunded: 1 });
    expect(some.querySelector('[data-reissued]')?.textContent).toContain('3 billets réémis');
    expect(some.querySelector('[data-refunded]')?.textContent).toContain('1 billet dont');
    const sold = await render({ resold: { count: 2, soldCents: 3500, dueCents: 3000 } });
    expect(sold.querySelector('[data-resold]')?.textContent?.replace(/\s/gu, ' ')).toContain(
      '2 billets revendus d’un client à un autre : 35,00 € payés par les acheteurs, 30,00 €',
    );
    const none = await render({ reissued: 0, refunded: 0 });
    expect(none.querySelector('[data-reissued]')).toBeNull();
    expect(none.querySelector('[data-refunded]')).toBeNull();
    expect(none.querySelector('[data-resold]')).toBeNull();
  });
});
