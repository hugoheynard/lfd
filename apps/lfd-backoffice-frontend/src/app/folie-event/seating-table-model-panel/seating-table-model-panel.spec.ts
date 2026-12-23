import { TestBed } from '@angular/core/testing';
import type { SeatingTableModelView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal } from '../__tests__/fixtures';
import { panelRef, tableModel } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingTableModelPanel } from './seating-table-model-panel';

const PLACE = { type: 'folie_event_venue', id: 'v_1' };
const ROUND = {
  name: 'Ronde 8',
  stock: 4,
  shape: 'round',
  widthCm: 150,
  lengthCm: 150,
  seats: 8,
  arrangement: 'around',
} as const;

async function render(model: SeatingTableModelView | null, canWrite = true) {
  const api = {
    addTableModel: vi.fn(async () => ({ id: 'model_9' })),
    correctTableModel: vi.fn(async () => undefined),
    moveTableModel: vi.fn(async () => undefined),
  };
  const { close, provider } = panelRef();
  TestBed.configureTestingModule({ providers: [provider, { provide: SeatingApi, useValue: api }] });
  const fixture = TestBed.createComponent(SeatingTableModelPanel);
  fixture.componentRef.setInput('data', { place: PLACE, model, canWrite });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('SeatingTableModelPanel', () => {
  it('un modèle neuf attend son nom, et se crée sur le lieu', async () => {
    const { panel, api, close } = await render(null);
    expect(panel.canSubmit()).toBe(false);
    await panel.save(ROUND);
    expect(api.addTableModel).toHaveBeenCalledExactlyOnceWith({ place: PLACE, ...ROUND });
    expect(close).toHaveBeenCalledWith('Modèle enregistré.');
  });

  it('corriger porte la version vue ; un refus reste dans le panneau', async () => {
    const { fixture, panel, root, api, close } = await render(tableModel());
    expect(panel.canSubmit()).toBe(true);
    api.correctTableModel.mockRejectedValueOnce(refusal('Ce modèle a changé.'));
    await panel.save(ROUND);
    await fixture.whenStable();
    expect(api.correctTableModel).toHaveBeenCalledWith('model_1', { ...ROUND, version: 2 });
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Ce modèle a changé.');
    expect(close).not.toHaveBeenCalled();
  });

  it('archivé, il se remet en service ; en lecture seule, aucun geste', async () => {
    const archived = await render(tableModel({ archived: true }));
    expect(archived.root.querySelector('[data-submit]')).toBeNull();
    await archived.panel.move('restore');
    expect(archived.api.moveTableModel).toHaveBeenCalledWith('model_1', 'restore', 2);
    TestBed.resetTestingModule();
    const reader = await render(tableModel(), false);
    expect(reader.root.querySelector('[data-submit], [data-archive], [data-restore]')).toBeNull();
  });
});
