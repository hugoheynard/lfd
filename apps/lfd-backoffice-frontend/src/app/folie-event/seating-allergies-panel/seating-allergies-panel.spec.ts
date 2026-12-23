import { TestBed } from '@angular/core/testing';
import type { SeatingAllergiesView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { allergies, allergyOptions, panelRef } from '../__tests__/seating-fixtures';
import { SeatingApi, sessionSubject } from '../data/seating-api';
import { SeatingAllergiesPanel } from './seating-allergies-panel';

const SESSION = sessionSubject('s_1');
const NONE = {
  answer: 'none',
  choices: [],
  note: '',
  consentGiven: true,
  consentVersion: 'v1',
} as const;

async function render(
  held: SeatingAllergiesView = allergies(),
  listFails = false,
  unnamed = false,
) {
  const api = {
    allergyOptions: vi.fn(async () => allergyOptions()),
    recordAllergies: vi.fn(async () => undefined),
    eraseAllergies: vi.fn(async () => undefined),
  };
  if (listFails) {
    api.allergyOptions.mockRejectedValueOnce(new Error('réseau'));
  }
  const { close, provider } = panelRef();
  TestBed.configureTestingModule({ providers: [provider, { provide: SeatingApi, useValue: api }] });
  const fixture = TestBed.createComponent(SeatingAllergiesPanel);
  fixture.componentRef.setInput('data', {
    subject: SESSION,
    guestRef: 'g_1',
    guestName: 'Marie',
    unnamed,
    held,
  });
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, api, close };
}

describe('SeatingAllergiesPanel', () => {
  it('enregistre, et ferme sans redire la réponse', async () => {
    const { panel, api, close } = await render();
    expect(panel.canSubmit()).toBe(false);
    await panel.record(NONE);
    expect(api.recordAllergies).toHaveBeenCalledExactlyOnceWith(SESSION, 'g_1', NONE);
    expect(close).toHaveBeenCalledExactlyOnceWith('Réponse enregistrée.');
  });

  it('prévient que nommer la personne ensuite effacera sa réponse', async () => {
    const warned = (root: Element) => root.querySelector('[data-unnamed]');
    expect(warned((await render(allergies(), false, true)).root)?.textContent).toContain(
      'efface la réponse',
    );
    TestBed.resetTestingModule();
    expect(warned((await render()).root)).toBeNull();
  });

  it('n’efface que ce qui existe', async () => {
    expect((await render()).root.querySelector('[data-erase]')).toBeNull();
    TestBed.resetTestingModule();
    const { panel, root, api } = await render(allergies({ answer: 'none' }));
    expect(root.querySelector('[data-erase]')).not.toBeNull();
    await panel.erase();
    expect(api.eraseAllergies).toHaveBeenCalledExactlyOnceWith(SESSION, 'g_1');
  });

  it('un refus reste dans le panneau', async () => {
    const { fixture, panel, root, api, close } = await render();
    api.recordAllergies.mockRejectedValueOnce(refusal('Ce texte d’accord a changé.'));
    await panel.record(NONE);
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('a changé');
    expect(close).not.toHaveBeenCalled();
  });

  it('sans la liste, rien ne s’enregistre, et on réessaie', async () => {
    const { fixture, panel, root } = await render(allergies(), true);
    expect(root.textContent).toContain('Impossible de lire la liste');
    expect(panel.canSubmit()).toBe(false);
    await panel.load();
    await fixture.whenStable();
    expect(root.querySelector('lfd-allergies-form')).not.toBeNull();
  });
});
