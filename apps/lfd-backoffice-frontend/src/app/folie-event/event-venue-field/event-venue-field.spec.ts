import { TestBed } from '@angular/core/testing';
import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, venue } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventVenueField } from './event-venue-field';

const HELD = { title: { fr: 'Fondance', en: 'Fondue' }, slug: 'fondance', version: 7 };
const SENT = {
  version: 7,
  title: { fr: 'Fondance', en: 'Fondue' },
  text: null,
  posterUrl: null,
  slug: 'fondance',
  opensAt: null,
  venueId: 'v_1',
  themeId: null,
};

async function render(change: Partial<FolieEventEventView> = {}) {
  const correct = vi.fn(async (_id: string, _payload: CorrectFolieEventEventPayload) => undefined);
  TestBed.configureTestingModule({
    providers: [notifyDouble().provider, { provide: TicketedEventsService, useValue: { correct } }],
  });
  const fixture = TestBed.createComponent(EventVenueField);
  fixture.componentRef.setInput('event', event({ ...HELD, ...change }));
  fixture.componentRef.setInput('editable', true);
  fixture.componentRef.setInput('venues', [venue('v_1'), venue('v_2')]);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, field: fixture.componentInstance, root, correct, changed };
}

describe('EventVenueField', () => {
  it('choisir enregistre, sans toucher au reste ; rechoisir le même n’envoie rien', async () => {
    const { field, correct, changed } = await render();
    await field.choose('v_1');
    expect(correct).not.toHaveBeenCalled();
    await field.choose('v_2');
    expect(correct).toHaveBeenCalledExactlyOnceWith('ev_1', { ...SENT, venueId: 'v_2' });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('un refus se dit, et le champ remontre le lieu enregistré', async () => {
    const { fixture, field, root, correct } = await render();
    correct.mockRejectedValueOnce(refusal('Lieu archivé.'));
    await field.choose('v_2');
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('archivé');
    expect(root.querySelector('fold-listbox')?.textContent).toContain('Lieu v_1');
  });

  it('hors brouillon, il ne se change pas, et le dit', async () => {
    const { fixture, field, root, correct } = await render();
    fixture.componentRef.setInput('editable', false);
    await fixture.whenStable();
    await field.choose('v_2');
    expect(correct).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Se change en brouillon');
  });
});
