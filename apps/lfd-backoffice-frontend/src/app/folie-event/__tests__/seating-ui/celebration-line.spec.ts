import { TestBed } from '@angular/core/testing';
import { CelebrationLine } from '@lfd/seating-ui';
import { describe, expect, it } from 'vitest';

import { celebration } from '../seating-fixtures';

async function render(change: Parameters<typeof celebration>[0]) {
  const fixture = TestBed.createComponent(CelebrationLine);
  fixture.componentRef.setInput('celebration', celebration(change));
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('CelebrationLine', () => {
  it('écrit une surprise en toutes lettres', async () => {
    const root = await render({ surprise: true, guestName: 'Marie' });
    expect(root.querySelector('[data-surprise]')?.textContent).toContain(
      'C’est une surprise : n’en parlez à personne de la tablée.',
    );
    expect(root.textContent).toContain('Marie (réservation Dupont)');
  });

  it('ne parle pas de surprise quand ce n’en est pas une', async () => {
    const root = await render({ kind: 'other', note: 'Départ en retraite' });
    expect(root.querySelector('[data-surprise]')).toBeNull();
    expect(root.textContent).toContain('Départ en retraite');
  });
});
