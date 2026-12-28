import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { refusal } from '../__tests__/fixtures';
import { DoorService } from '../data/door.service';
import { OpenDoorAccessPanel } from './open-door-access-panel';

const ISSUED = {
  id: 'da_1',
  openingCode: 'k3Y-c0de',
  openingExpiresAt: '2030-01-10T20:15:00.000Z',
};

async function render(issue = vi.fn(async () => ISSUED)) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: FoldPanelRef, useValue: { close } },
      { provide: DoorService, useValue: { issue } },
    ],
  });
  const fixture = TestBed.createComponent(OpenDoorAccessPanel);
  fixture.componentRef.setInput('data', { sessionId: 's_1', sessionLabel: 'ven. 10 janv.' });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, issue, close };
}

describe('OpenDoorAccessPanel', () => {
  it('demande un nom de porte', async () => {
    const { panel } = await render();
    expect(panel.canSubmit()).toBe(false);
    panel.label.set('  ');
    expect(panel.canSubmit()).toBe(false);
    panel.label.set('Porte B');
    expect(panel.canSubmit()).toBe(true);
  });

  it('montre le code une fois, en QR et en texte, avec son expiration', async () => {
    const { fixture, panel, root, issue, close } = await render();
    panel.label.set(' Porte B ');
    await panel.submit();
    await fixture.whenStable();
    expect(issue).toHaveBeenCalledWith('s_1', { label: 'Porte B' }, expect.any(String));
    expect(root.querySelector('app-qr-code')).not.toBeNull();
    expect(root.querySelector('[data-code]')?.textContent).toBe('k3Y-c0de');
    expect(root.textContent).toContain('15 minutes');
    expect(root.textContent).toContain('ne se revoit pas');
    expect(panel.canSubmit()).toBe(false);
    (root.querySelector('[data-done]') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un refus de l’API se dit, et rien n’est montré', async () => {
    const { fixture, panel, root } = await render(
      vi.fn(async () => Promise.reject(refusal('La séance est terminée.'))),
    );
    panel.label.set('Porte B');
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('La séance est terminée.');
    expect(root.querySelector('[data-code]')).toBeNull();
  });
});
