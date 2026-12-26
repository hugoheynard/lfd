import { inputBinding, outputBinding, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { mount } from '../../../shared/table/table-testing';
import { GuestRow } from './guest-row';

const ATTENDEE = '/api/lfd/folie-event/public/tickets/t1/attendee';
const LINK = '/api/lfd/folie-event/public/tickets/t1/guest-link';

function open(name: string | null, isOpen = true, { answered = true, answersOpen = true } = {}) {
  const guest = signal({ ticketId: 't1', name, answered });
  const changed = vi.fn();
  const screen = mount(GuestRow, [
    inputBinding('token', () => 'jeton'),
    inputBinding('guest', guest),
    inputBinding('ticketLabel', () => 'Billet ABCD-1234 · Dîner'),
    inputBinding('evening', () => 'La Soirée'),
    inputBinding('open', () => isOpen),
    inputBinding('servesMeal', () => true),
    inputBinding('answersOpen', () => answersOpen),
    outputBinding('changed', changed),
  ]);
  return { ...screen, changed };
}

describe('qui vient avec ce billet', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('le nom d’abord : sans nom, aucun lien ne se crée', async () => {
    const { host, http, click, type, changed, settled } = open(null);
    expect(host.querySelector('[data-create-link]')).toBeNull();
    await click('[data-first-name]');
    await type('input', ' Léo  Martin ');
    await click('[data-save-name]');
    const sent = http.expectOne(ATTENDEE);
    expect(sent.request.body).toEqual({ name: 'Léo Martin', email: null, samePerson: false });
    sent.flush(null);
    await settled();
    expect(changed).toHaveBeenCalled();
  });

  it('dit s’il a répondu, et rien tant que personne ne peut répondre en ligne', () => {
    const said = (change: { answered?: boolean; answersOpen?: boolean }) =>
      open('Léo', true, change).host.querySelector('[data-answered]')?.textContent?.trim();
    expect(said({ answered: true })).toBe('A répondu pour le repas');
    TestBed.resetTestingModule();
    expect(said({ answered: false })).toBe('N’a pas encore répondu pour le repas');
    TestBed.resetTestingModule();
    expect(said({ answersOpen: false })).toBeUndefined();
  });

  it('nommer un billet qui a déjà une réponse prévient, sans dire laquelle', async () => {
    const answered = open(null);
    await answered.click('[data-first-name]');
    const warning = answered.host.querySelector('[data-answer-lost]')?.textContent ?? '';
    expect(warning).toContain('Une réponse sur les allergies est déjà notée');
    TestBed.resetTestingModule();
    const silent = open(null, true, { answered: false });
    await silent.click('[data-first-name]');
    expect(silent.host.querySelector('[data-answer-lost]')).toBeNull();
  });

  it('corriger un nom garde la même personne', async () => {
    const { host, http, click, type } = open('Léo Matin');
    await click('[data-correct]');
    expect(host.querySelector('input')?.value).toBe('Léo Matin');
    expect(host.querySelector('[data-warning]')).toBeNull();
    await type('input', 'Léo Martin');
    await click('[data-save-name]');
    expect(http.expectOne(ATTENDEE).request.body).toMatchObject({ samePerson: true });
  });

  it('une autre personne : prévient que la réponse et le lien se perdent', async () => {
    const { host, http, click, type } = open('Léo');
    await click('[data-someone-else]');
    const warning = host.querySelector('[data-warning]')?.textContent ?? '';
    expect(warning).toContain('sa réponse s’efface');
    expect(warning).toContain('ne marchera plus');
    await type('input', 'Zoé');
    await click('[data-save-name]');
    expect(http.expectOne(ATTENDEE).request.body).toMatchObject({ name: 'Zoé', samePerson: false });
  });

  it('un homonyme part comme une autre personne, et l’écran conseille une initiale', async () => {
    const { host, http, click, type } = open('Léo');
    await click('[data-someone-else]');
    await type('input', 'Léo ');
    expect(host.querySelector('[data-same-name]')).not.toBeNull();
    await click('[data-save-name]');
    expect(http.expectOne(ATTENDEE).request.body).toMatchObject({ name: 'Léo', samePerson: false });
  });

  it('crée le lien, le jeton dans le fragment ; le refaire prévient d’abord', async () => {
    const writeText = vi.fn((text: string) => Promise.resolve(text));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { host, http, click, press, settled } = open('Léo');
    await click('[data-create-link]');
    http.expectOne(LINK).flush({ token: 'jeton-du-convive' });
    await settled();
    await click('[data-copy]');
    expect(writeText.mock.calls[0]?.[0]).toContain('/convive#jeton-du-convive');
    await click('[data-renew-link]');
    http.expectNone(LINK);
    expect(host.textContent).toContain('Le lien déjà envoyé ne marchera plus');
    await press('Refaire le lien');
    http.expectOne(LINK);
  });

  it('la date limite passée, le nom se lit seulement', () => {
    const { host } = open('Léo', false);
    expect(host.textContent).toContain('Léo');
    expect(host.querySelector('button')).toBeNull();
  });
});
