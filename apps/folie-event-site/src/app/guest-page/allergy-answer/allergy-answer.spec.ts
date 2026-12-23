import { inputBinding, outputBinding, signal } from '@angular/core';
import type { FolieEventAllergyOptionsView } from '@lfd/folie-event-contracts';

import { mount } from '../../shared/table/table-testing';
import { AllergyAnswer } from './allergy-answer';

const URL = '/api/lfd/folie-event/public/guest/allergies';
const OPTIONS: FolieEventAllergyOptionsView = {
  categories: [
    {
      key: 'nuts',
      label: 'Fruits à coque',
      entries: [
        { code: 'hazelnut', label: 'Noisettes' },
        { code: 'almond', label: 'Amandes' },
      ],
    },
    { key: 'milk', label: 'Lait', entries: [{ code: 'milk', label: 'Lait' }] },
  ],
  consentText: 'Avec votre accord…',
  consentVersion: 'v1',
};

function open(state: { options?: null; answeredAt?: string | null; open?: boolean } = {}) {
  const answeredAt = signal(state.answeredAt ?? null);
  const changed = vi.fn();
  const screen = mount(AllergyAnswer, [
    inputBinding('token', () => 'jeton'),
    inputBinding('options', () => (state.options === null ? null : OPTIONS)),
    inputBinding('answeredAt', answeredAt),
    inputBinding('open', () => state.open ?? true),
    outputBinding('changed', changed),
  ]);
  const sendButton = () => screen.host.querySelector<HTMLButtonElement>('[data-send]');
  return { ...screen, answeredAt, changed, sendButton };
}

const NOW = new Date().toISOString();

describe('la réponse d’un convive', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('ni réponse ni accord ne sont donnés d’avance', async () => {
    const { host, sendButton, click } = open();
    expect(host.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(sendButton()?.disabled).toBe(true);
    await click('[data-choice="none"]');
    expect(host.querySelector<HTMLInputElement>('[data-consent] input')?.checked).toBe(false);
    expect(host.querySelector('[data-consent-text]')?.textContent).toBe('Avec votre accord…');
    expect(sendButton()?.disabled).toBe(true);
  });

  it('une famille cochée entière remplace ses éléments', async () => {
    const { host, http, click, type } = open();
    await click('[data-choice="declared"]');
    await click('fold-disclosure button');
    await click('.entries input');
    await click('app-allergen-family input');
    await type('textarea', ' même en traces ');
    await click('[data-consent] input');
    await click('[data-send]');
    expect(http.expectOne(URL).request.body).toEqual({
      answer: 'declared',
      choices: [{ kind: 'category', key: 'nuts' }],
      note: 'même en traces',
      consentGiven: true,
      consentVersion: 'v1',
    });
    expect(host.querySelector('[data-refusal]')).toBeNull();
  });

  it('« aucune » n’emporte rien de ce qui était coché avant', async () => {
    const { http, click, type } = open();
    await click('[data-choice="declared"]');
    await click('app-allergen-family input');
    await type('textarea', 'noix');
    await click('[data-choice="none"]');
    await click('[data-consent] input');
    await click('[data-send]');
    expect(http.expectOne(URL).request.body).toMatchObject({
      answer: 'none',
      choices: [],
      note: '',
    });
  });

  it('🔴 envoyée, la réponse n’est plus nulle part : ni à l’écran, ni dans le navigateur', async () => {
    const { host, http, click, type, settled, answeredAt, changed } = open();
    await click('[data-choice="declared"]');
    await type('textarea', 'arachides');
    await click('[data-consent] input');
    await click('[data-send]');
    http.expectOne(URL).flush(null);
    await settled();
    expect(changed).toHaveBeenCalled();
    expect(host.querySelector('form')).toBeNull();
    answeredAt.set(NOW);
    await settled();
    expect(host.querySelector('[data-received]')?.textContent).toContain('Réponse reçue le');
    expect(host.textContent).not.toContain('arachides');
    expect(sessionStorage.length + localStorage.length).toBe(0);
    await click('[data-replace]');
    expect(host.querySelector('[aria-pressed="true"]')).toBeNull();
    await click('[data-choice="declared"]');
    expect(host.querySelector('textarea')?.value).toBe('');
  });

  it('quitter la page vide la saisie', async () => {
    const { host, click, type, fixture } = open();
    await click('[data-choice="declared"]');
    await type('textarea', 'arachides');
    window.dispatchEvent(new Event('pagehide'));
    fixture.detectChanges();
    expect(host.querySelector('textarea')).toBeNull();
    expect(host.querySelector('[aria-pressed="true"]')).toBeNull();
  });

  it('un refus garde la saisie, à renvoyer', async () => {
    const { host, http, click, settled } = open();
    await click('[data-choice="none"]');
    await click('[data-consent] input');
    await click('[data-send]');
    http
      .expectOne(URL)
      .flush({ message: 'Le texte d’accord a changé.' }, { status: 409, statusText: 'x' });
    await settled();
    expect(host.querySelector('[data-refusal]')?.textContent).toContain('a changé');
    expect(host.querySelector('[data-choice="none"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('sans options et sans réponse, ne parle d’aucune allergie', () => {
    expect(open({ options: null }).host.textContent.trim()).toBe('');
  });

  it('sans options, une réponse déjà donnée s’efface, sans parler d’allergie', async () => {
    const { host, http, click, press, settled } = open({
      options: null,
      answeredAt: NOW,
      open: false,
    });
    expect(host.textContent).not.toMatch(/allergie/iu);
    expect(host.querySelector('[data-replace]')).toBeNull();
    await click('[data-erase]');
    http.expectNone(URL);
    await press('Effacer');
    const sent = http.expectOne(URL);
    expect(sent.request.method).toBe('DELETE');
    sent.flush(null);
    await settled();
    expect(host.querySelector('[data-erased]')).not.toBeNull();
    expect(host.querySelector('[data-received]')).toBeNull();
  });

  it('la date limite passée, on efface encore, on ne répond plus', () => {
    const { host } = open({ open: false, answeredAt: NOW });
    expect(host.querySelector('form')).toBeNull();
    expect(host.querySelector('[data-replace]')).toBeNull();
    expect(host.querySelector('[data-erase]')).not.toBeNull();
  });
});
