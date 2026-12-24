import { TestBed } from '@angular/core/testing';
import type { CorrectFolieEventEventPayload, FolieEventEventView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { event, notifyDouble, refusal, theme, venue } from '../__tests__/fixtures';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventDetailsCard } from './event-details-card';

async function render(held: FolieEventEventView, editable = true) {
  const correct = vi.fn(async (_id: string, _payload: CorrectFolieEventEventPayload) => undefined);
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: TicketedEventsService, useValue: { correct } }],
  });
  const fixture = TestBed.createComponent(EventDetailsCard);
  fixture.componentRef.setInput('event', held);
  fixture.componentRef.setInput('choices', { venues: [venue('v_1')], themes: [theme('t_2')] });
  fixture.componentRef.setInput('editable', editable);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, correct, changed };
}

describe('EventDetailsCard', () => {
  it('rien à enregistrer tant que rien ne change, ni sans le droit', async () => {
    const { card } = await render(event());
    expect(card.canSave()).toBe(false);
    TestBed.resetTestingModule();
    const readOnly = await render(event(), false);
    readOnly.card.set({ slug: 'autre' });
    expect(readOnly.card.canSave()).toBe(false);
  });

  it('une ouverture à moitié saisie bloque « Enregistrer »', async () => {
    const { card } = await render(event());
    card.set({ opensDay: '2030-01-01' });
    expect(card.canSave()).toBe(false);
    card.set({ opensTime: '10:00' });
    expect(card.canSave()).toBe(true);
  });

  it('envoie la fiche entière avec la version vue', async () => {
    const { card, correct, changed } = await render(event());
    card.set({
      title: { fr: ' Soirée disco ', en: '' },
      text: { fr: '', en: ' ' },
      slug: ' soiree-disco ',
      opensDay: '2030-01-01',
      opensTime: '10:00',
      minimumAge: 18,
      entryConditions: { fr: ' Tenue correcte ', en: '' },
      needsSeatingPlan: true,
      sellsAfterStart: true,
    });
    await card.save();
    expect(correct).toHaveBeenCalledExactlyOnceWith('ev_1', {
      version: 7,
      title: { fr: 'Soirée disco' },
      text: null,
      posterUrl: null,
      slug: 'soiree-disco',
      opensAt: { day: '2030-01-01', time: '10:00' },
      venueId: 'v_1',
      themeId: null,
      minimumAge: 18,
      entryConditions: { fr: 'Tenue correcte' },
      needsSeatingPlan: true,
      sellsAfterStart: true,
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('choisir un thème reprend son affiche et son texte dans la saisie', async () => {
    const { card } = await render(event());
    card.chooseTheme('t_2');
    expect(card.draft()).toMatchObject({
      themeId: 't_2',
      posterUrl: 'https://cdn.test/t_2.jpg',
      text: { fr: 'Texte t_2', en: '' },
    });
    card.chooseTheme(null);
    expect(card.draft()).toMatchObject({ themeId: null, posterUrl: 'https://cdn.test/t_2.jpg' });
  });

  /** Régression : relire l'événement, même identique, effaçait la saisie en cours des autres cartes. */
  it('relire l’événement sans changement garde la saisie en cours', async () => {
    const { fixture, card } = await render(event());
    card.set({ slug: 'en-cours' });
    fixture.componentRef.setInput('event', event());
    await fixture.whenStable();
    expect(card.draft().slug).toBe('en-cours');
  });

  it('relire un événement changé reprend ce que le serveur tient', async () => {
    const { fixture, card } = await render(event());
    card.set({ slug: 'en-cours' });
    fixture.componentRef.setInput('event', event({ slug: 'renommee', version: 8 }));
    await fixture.whenStable();
    expect(card.draft().slug).toBe('renommee');
  });

  it('garde le refus de l’API sous les yeux, et la saisie', async () => {
    const { fixture, card, root, correct, changed } = await render(event());
    correct.mockRejectedValueOnce(refusal('Cette adresse est déjà prise.'));
    card.set({ slug: 'prise' });
    await card.save();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('déjà prise');
    expect(card.draft().slug).toBe('prise');
    expect(changed).not.toHaveBeenCalled();
  });
});
