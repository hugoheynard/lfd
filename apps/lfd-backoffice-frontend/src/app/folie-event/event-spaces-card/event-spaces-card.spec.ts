import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  ChooseFolieEventSpacesPayload,
  FolieEventSpaceChoiceView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle, spaceChoice } from '../__tests__/fixtures';
import { type SpaceHolder, SpacesService } from '../data/spaces.service';
import { EventSpacesCard } from './event-spaces-card';

const HOLDER: SpaceHolder = { type: 'events', id: 'ev_1' };

async function render(held: FolieEventSpaceChoiceView, editable = true) {
  const of = vi.fn(async (_holder: SpaceHolder) => held);
  const choose = vi.fn(
    async (_holder: SpaceHolder, _payload: ChooseFolieEventSpacesPayload) => undefined,
  );
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provider, { provide: SpacesService, useValue: { of, choose } }],
  });
  const fixture = TestBed.createComponent(EventSpacesCard);
  fixture.componentRef.setInput('holder', HOLDER);
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const refresh = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await refresh();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, of, choose, changed, notify, refresh };
}

describe('EventSpacesCard', () => {
  it('montre les espaces choisis et la jauge qui en découle', async () => {
    const { card, root } = await render(spaceChoice());
    expect([...card.selected()]).toEqual(['ground']);
    expect(root.querySelector('[data-attendance]')?.textContent).toContain('120 personnes');
    expect(card.canSave()).toBe(false);
  });

  it('enregistre le choix avec la version lue, puis relit et prévient la page', async () => {
    const { card, choose, of, changed, refresh } = await render(spaceChoice());
    card.toggle('atelier', true);
    expect(card.canSave()).toBe(true);
    await card.save();
    await refresh();
    expect(choose).toHaveBeenCalledExactlyOnceWith(HOLDER, {
      spaceIds: ['ground', 'atelier'],
      version: 4,
    });
    expect(changed).toHaveBeenCalledOnce();
    expect(of).toHaveBeenCalledTimes(2);
  });

  /** Régression : enregistrer une autre carte relisait celle-ci, et décochait ce qui n'était pas enregistré. */
  it('une relecture sans changement garde les espaces cochés', async () => {
    const { card, of } = await render(spaceChoice());
    card.toggle('atelier', true);
    of.mockResolvedValueOnce(spaceChoice());
    await card.load();
    expect([...card.selected()]).toEqual(['ground', 'atelier']);
  });

  it('un refus reste sur la carte, la saisie avec', async () => {
    const { card, root, choose, changed, refresh } = await render(spaceChoice());
    choose.mockRejectedValueOnce(refusal('Rechargez la page.'));
    card.toggle('ground', false);
    await card.save();
    await refresh();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Rechargez la page.');
    expect(card.selected().size).toBe(0);
    expect(changed).not.toHaveBeenCalled();
  });

  it('signale une autre soirée au même endroit à la même heure', async () => {
    const clash = {
      eventId: 'ev_2',
      title: 'DJ guest',
      startsAt: '2030-01-03T20:00:00.000Z',
      spaces: ['Folie Ground'],
    };
    const { root } = await render(spaceChoice({ clashes: [clash] }));
    expect(root.querySelector('[data-clash]')?.textContent).toContain('DJ guest');
    expect(root.querySelector('[data-clash] a')?.getAttribute('href')).toBe(
      '/folie-event/evenements/ev_2',
    );
  });

  it('une date dit qu’elle suit son récurrent, ou propose d’y revenir', async () => {
    const following = await render(spaceChoice({ recurringEventId: 'rec_1', follows: true }));
    expect(following.root.querySelector('[data-follows]')).not.toBeNull();
    TestBed.resetTestingModule();
    const own = await render(spaceChoice({ recurringEventId: 'rec_1' }));
    own.root.querySelector<HTMLElement>('[data-follow]')?.click();
    await own.refresh();
    expect(own.choose).toHaveBeenCalledExactlyOnceWith(HOLDER, { spaceIds: null, version: 4 });
  });

  it('sans lieu ou sans espace, dit quoi faire ; en lecture seule, rien à enregistrer', async () => {
    const none = await render(spaceChoice({ venueId: null, spaces: [], attendance: null }));
    expect(none.root.querySelector('[data-no-venue]')).not.toBeNull();
    TestBed.resetTestingModule();
    const empty = await render(spaceChoice({ spaces: [] }));
    expect(empty.root.querySelector('[data-no-space] a')?.getAttribute('href')).toBe(
      '/folie-event/lieux/v_1?onglet=espaces',
    );
    TestBed.resetTestingModule();
    const { card, root } = await render(spaceChoice(), false);
    card.toggle('atelier', true);
    expect(card.canSave()).toBe(false);
    expect(root.querySelector('[data-save]')).toBeNull();
  });

  it('compare les billets pris aux espaces cochés, et propose ceux qu’il faut', async () => {
    const [ground, atelier] = spaceChoice().spaces;
    if (ground === undefined || atelier === undefined) {
      throw new RangeError('deux espaces attendus');
    }
    const cellar = { ...atelier, id: 'cellar', name: 'La Cave', maxAttendance: 60 };
    const need = (root: HTMLElement) => root.querySelector('[data-need]');

    const fits = await render(spaceChoice({ sold: 120 }));
    expect(need(fits.root)?.textContent).toContain('120 billets pris : Folie Ground suffit (120)');
    expect(fits.root.querySelector('[data-assign]')).toBeNull();
    TestBed.resetTestingModule();

    const short = await render(spaceChoice({ sold: 121, spaces: [ground, atelier, cellar] }));
    expect(need(short.root)?.getAttribute('data-need')).toBe('short');
    const assign = short.root.querySelector<HTMLButtonElement>('[data-assign]');
    expect(assign?.textContent).toContain('Attribuer Folie Ground et La Cave (180)');
    assign?.click();
    await short.refresh();
    expect(short.choose).toHaveBeenCalledExactlyOnceWith(HOLDER, {
      spaceIds: ['ground', 'cellar'],
      version: 4,
    });
  });

  it('sans espace, dit que la vente continue ; un récurrent, ou rien de vendu, ne compare rien', async () => {
    const spaces = spaceChoice().spaces.map((space) => ({ ...space, chosen: false }));
    const open = await render(spaceChoice({ sold: 96, spaces }));
    expect(open.root.querySelector('[data-need]')?.textContent).toContain('espaces à attribuer');
    expect(open.root.querySelector('[data-assign]')?.textContent).toContain('Folie Ground (120)');
    TestBed.resetTestingModule();
    const unsold = await render(spaceChoice({ sold: 0 }));
    expect(unsold.root.querySelector('[data-need]')).toBeNull();
    TestBed.resetTestingModule();
    const recurring = await render(spaceChoice({ sold: null }));
    expect(recurring.root.querySelector('[data-need]')).toBeNull();
  });
});
