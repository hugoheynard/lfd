import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal } from '../__tests__/fixtures';
import { booking, panelRef, plan } from '../__tests__/seating-fixtures';
import { SeatingApi } from '../data/seating-api';
import { SeatingSettingsPanel } from './seating-settings-panel';

async function render(canWrite = true) {
  const configure = vi.fn(async () => undefined);
  const { close, provider } = panelRef();
  TestBed.configureTestingModule({
    providers: [
      provider,
      notifyDouble().provider,
      { provide: SeatingApi, useValue: { configure } },
    ],
  });
  const fixture = TestBed.createComponent(SeatingSettingsPanel);
  fixture.componentRef.setInput('data', {
    plan: plan([booking('A', [['t_1', 1], null])]),
    canWrite,
  });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, configure, close };
}

describe('SeatingSettingsPanel', () => {
  it('n’enregistre que ce qui a changé', async () => {
    const { panel, configure, close } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.toggle('entry', true);
    panel.set({ servesMeal: true, guestDeadlineHours: 24 });
    await panel.submit();
    expect(configure).toHaveBeenCalledExactlyOnceWith(
      { type: 'folie_event_session', id: 's_1' },
      { seatedCategoryIds: ['dinner', 'entry'], servesMeal: true, guestDeadlineHours: 24 },
    );
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('prévient avant de retirer leur place à des convives assis', async () => {
    const { fixture, panel, root } = await render();
    expect(root.querySelector('[data-unseats]')).toBeNull();
    panel.toggle('dinner', false);
    await fixture.whenStable();
    expect(root.querySelector('[data-unseats]')?.textContent).toContain(
      'Une personne déjà placée va perdre sa place.',
    );
  });

  it('un refus reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, configure, close } = await render();
    configure.mockRejectedValueOnce(refusal('Tarif inconnu.'));
    panel.set({ servesMeal: true });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Tarif inconnu.');
    expect(panel.draft().servesMeal).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  it('en lecture seule, aucun bouton pour enregistrer', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-submit]')).toBeNull();
  });
});
