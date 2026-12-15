import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../__tests__/stock-fixture';
import { httpRefusal } from '../__tests__/http-refusal';
import { TransfersService } from '../data/transfers.service';
import { DraftTransferPanel } from './draft-transfer-panel';

async function render() {
  const draft = vi.fn(async (_payload: unknown, _key: string) => ({ id: 'trf_9' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: TransfersService, useValue: { draft } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(DraftTransferPanel);
  fixture.componentRef.setInput('data', { locations: LOCATIONS });
  await fixture.whenStable();
  return { panel: fixture.componentInstance, draft, close };
}

describe('DraftTransferPanel', () => {
  it('crée le brouillon, et un réessai garde la même clé', async () => {
    const { panel, draft, close } = await render();
    panel.originId.set('loc_w');
    panel.destinationId.set('loc_q');
    draft.mockRejectedValueOnce(httpRefusal('Réessayez.'));
    await panel.submit();
    expect(close).not.toHaveBeenCalled();
    await panel.submit();
    expect(draft.mock.calls[1]?.[0]).toEqual({
      originLocationId: 'loc_w',
      destinationLocationId: 'loc_q',
      expectedArrivalOn: null,
      lines: [],
    });
    expect(draft.mock.calls[1]?.[1]).toBe(draft.mock.calls[0]?.[1]);
    expect(close).toHaveBeenCalledWith('trf_9');
  });

  it('mène au bon écran quand rien ne voyage', async () => {
    const { panel } = await render();
    panel.originId.set('loc_w');
    panel.destinationId.set('loc_w');
    expect(panel.routeProblem()).toContain('Rangement');
    panel.destinationId.set('loc_o');
    expect(panel.routeProblem()).toContain('Web');
    expect(panel.canSubmit()).toBe(false);
  });
});
