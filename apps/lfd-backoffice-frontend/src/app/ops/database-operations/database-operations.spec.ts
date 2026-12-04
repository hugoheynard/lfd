import { TestBed } from '@angular/core/testing';

import type { DatabaseOperationsReport } from '@lfd/ops-contract';

import { DatabaseOperations } from './database-operations';

const REPORT: DatabaseOperationsReport = {
  since: '2026-01-01T06:00:00.000Z',
  schemas: [
    { name: 'public', schema: 'public', operations: 300, perMinute: 30 },
    { name: 'ops', schema: 'ops', operations: 100, perMinute: 10 },
  ],
  models: [
    { name: 'StaffNotification', schema: 'public', operations: 200, perMinute: 20 },
    { name: 'NodeStatusLog', schema: 'ops', operations: 100, perMinute: 10 },
  ],
};

function render(report: DatabaseOperationsReport | null): HTMLElement {
  const fixture = TestBed.createComponent(DatabaseOperations);
  fixture.componentRef.setInput('report', report);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('DatabaseOperations', () => {
  it('dit que rien n’est compté quand l’API ne rend pas de relevé', () => {
    const element = render(null);

    expect(element.textContent).toContain('Rien de compté');
    expect(element.querySelectorAll('table')).toHaveLength(0);
  });

  it('range les schémas puis les modèles, chacun avec sa barre de part', () => {
    const element = render(REPORT);
    const [schemas, models] = Array.from(element.querySelectorAll('table'));

    expect(schemas?.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(models?.textContent).toContain('StaffNotification');
    const firstShare = models?.querySelector<HTMLElement>('.share');
    expect(firstShare?.style.width).toBe('50%');
  });

  it('projette le régime sur un mois, la seule forme comparable au forfait', () => {
    const element = render(REPORT);

    // 40 /min × 60 × 24 × 30 = 1 728 000.
    expect(element.querySelector('.lead')?.textContent?.replace(/\s/g, '')).toContain('1,728,000');
  });
});
