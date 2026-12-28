import { TestBed } from '@angular/core/testing';
import { PartyRequests } from '@lfd/seating-ui';
import { describe, expect, it, vi } from 'vitest';

import { click, request } from '../seating-fixtures';

async function render(editable = true, busy = false) {
  const fixture = TestBed.createComponent(PartyRequests);
  fixture.componentRef.setInput('requests', [
    request('A', 'B', { targetTableNumbers: [4] }),
    request('C', 'B'),
  ]);
  fixture.componentRef.setInput('editable', editable);
  fixture.componentRef.setInput('busy', busy);
  const decided = vi.fn();
  fixture.componentInstance.decided.subscribe(decided);
  await fixture.whenStable();
  return { root: fixture.nativeElement as HTMLElement, decided };
}

describe('PartyRequests', () => {
  it('dit qui veut rejoindre quoi, et que personne ne bouge', async () => {
    const { root } = await render();
    expect(root.textContent).toContain('2 demandes de clients');
    expect(root.textContent).toContain('sans déplacer personne');
    const line = root.querySelector('[data-request="A-B"]');
    expect(line?.textContent).toContain('2 personnes veulent rejoindre la table 4');
    expect(line?.textContent).toContain('Famille A veut être avec Famille B');
  });

  it('accepte ou refuse la bonne demande', async () => {
    const { root, decided } = await render();
    click(root, '[data-request="A-B"] [data-accept]');
    click(root, '[data-request="C-B"] [data-decline]');
    expect(decided.mock.calls).toEqual([
      [{ requestId: 'A-B', accepted: true }],
      [{ requestId: 'C-B', accepted: false }],
    ]);
  });

  it('en lecture seule, la demande se lit sans bouton', async () => {
    const { root } = await render(false);
    expect(root.querySelector('[data-request="A-B"]')).not.toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });
});
