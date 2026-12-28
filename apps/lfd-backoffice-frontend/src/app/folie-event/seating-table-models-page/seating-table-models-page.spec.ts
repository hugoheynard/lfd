import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, permissions, settle } from '../__tests__/fixtures';
import { tableModel } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingTableModelPanel } from '../seating-table-model-panel/seating-table-model-panel';
import { SeatingTableModelsPage } from './seating-table-models-page';

const PLACE = { type: 'folie_event_venue', id: 'v_1' };

async function render(...granted: StaffPermission[]) {
  const tableModels = vi.fn(async () => [
    tableModel(),
    tableModel({ id: 'old', name: 'Ancien', archived: true }),
  ]);
  const open = vi.fn(() => ({ closed: Promise.resolve<string | undefined>('Modèle enregistré.') }));
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      permissions(...granted),
      { provide: SeatingApi, useValue: { tableModels } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(SeatingTableModelsPage);
  fixture.componentRef.setInput('id', 'v_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, tableModels, open, notify };
}

describe('SeatingTableModelsPage', () => {
  it('montre les modèles en service, et la place de chacun', async () => {
    const { root, tableModels } = await render('seating_plans:read');
    expect(tableModels).toHaveBeenCalledExactlyOnceWith(PLACE);
    for (const text of ['Banquet', '2,4 × 0,8 m', 'Face à face', '60 cm']) {
      expect(root.textContent).toContain(text);
    }
    expect(root.textContent).not.toContain('Ancien');
    expect(root.querySelector('[data-create]')).toBeNull();
  });

  it('un modèle enregistré se dit, et la bibliothèque est relue', async () => {
    const { page, open, tableModels, notify } = await render(
      'seating_plans:read',
      'seating_plans:write',
    );
    await page.open(null);
    expect(open).toHaveBeenCalledWith(SeatingTableModelPanel, {
      data: { place: PLACE, model: null, canWrite: true },
    });
    expect(notify.success).toHaveBeenCalledWith('Modèle enregistré.');
    expect(tableModels).toHaveBeenCalledTimes(2);
  });

  it('un échec de chargement ne se lit pas comme « aucun modèle »', async () => {
    const { fixture, page, root, tableModels } = await render('seating_plans:read');
    tableModels.mockRejectedValueOnce(new Error('réseau'));
    await page.load();
    await fixture.whenStable();
    expect(root.textContent).toContain('Impossible de charger la bibliothèque');
    expect(root.textContent).not.toContain('Aucun modèle');
  });
});
