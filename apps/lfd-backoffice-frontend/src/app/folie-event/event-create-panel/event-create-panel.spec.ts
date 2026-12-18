import { TestBed } from '@angular/core/testing';
import type { DraftFolieEventEventPayload, FolieEventCompanyView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, refusal, theme, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventCreatePanel } from './event-create-panel';

async function render(companies: readonly FolieEventCompanyView[]) {
  const draft = vi.fn(async (_payload: DraftFolieEventEventPayload, _key: string) => ({
    id: 'ev_new',
  }));
  const choicesOf = vi.fn(async (legalEntityId: string) => ({
    venues: [venue('v_1', legalEntityId)],
    themes: [theme('t_1', legalEntityId)],
  }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close } },
      { provide: TicketedEventsService, useValue: { draft } },
      { provide: ProgrammeService, useValue: { choicesOf } },
    ],
  });
  const fixture = TestBed.createComponent(EventCreatePanel);
  fixture.componentRef.setInput('data', { companies });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, draft, choicesOf, close };
}

describe('EventCreatePanel', () => {
  it('une seule société en service se choisit d’elle-même, et charge ses choix', async () => {
    const { panel, choicesOf } = await render([company('le_1'), company('le_old', true)]);
    expect(panel.company()).toBe('le_1');
    expect(choicesOf).toHaveBeenCalledExactlyOnceWith('le_1');
  });

  it('plusieurs sociétés : rien n’est choisi, et rien ne part sans société ni titre', async () => {
    const { panel } = await render([company('le_1'), company('le_2')]);
    expect(panel.company()).toBeNull();
    panel.title.set('Soirée');
    expect(panel.canSubmit()).toBe(false);
    panel.company.set('le_2');
    expect(panel.canSubmit()).toBe(true);
    panel.title.set('   ');
    expect(panel.canSubmit()).toBe(false);
  });

  it('changer de société remet le lieu et le thème à choisir', async () => {
    const { fixture, panel } = await render([company('le_1'), company('le_2')]);
    panel.company.set('le_1');
    await fixture.whenStable();
    panel.venue.set('v_1');
    panel.theme.set('t_1');
    panel.company.set('le_2');
    await fixture.whenStable();
    expect(panel.venue()).toBeNull();
    expect(panel.theme()).toBeNull();
  });

  it('envoie le titre rogné, le lieu et le thème, et ferme sur l’identifiant', async () => {
    const { panel, draft, close } = await render([company('le_1')]);
    panel.title.set(' Soirée disco ');
    panel.venue.set('v_1');
    panel.theme.set('t_1');
    await panel.submit();
    expect(draft).toHaveBeenCalledExactlyOnceWith(
      { legalEntityId: 'le_1', title: { fr: 'Soirée disco' }, venueId: 'v_1', themeId: 't_1' },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith('ev_new');
  });

  it('garde le refus dans le panneau, et la saisie', async () => {
    const { fixture, panel, root, draft, close } = await render([company('le_1')]);
    draft.mockRejectedValueOnce(refusal('Ce titre existe déjà.'));
    panel.title.set('Soirée');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Ce titre existe déjà.');
    expect(panel.title()).toBe('Soirée');
    expect(close).not.toHaveBeenCalled();
  });
});
