import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { refusal, settle } from '../__tests__/fixtures';
import { SalesService } from '../data/sales.service';
import { PublicationGapsCard } from './publication-gaps-card';

async function render(publicationGaps: () => Promise<{ missing: readonly string[] }>) {
  TestBed.configureTestingModule({
    providers: [{ provide: SalesService, useValue: { publicationGaps } }],
  });
  const fixture = TestBed.createComponent(PublicationGapsCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  return { fixture, root: fixture.nativeElement as HTMLElement, redraw };
}

describe('PublicationGapsCard', () => {
  it('liste ce qui manque, puis se relit après un enregistrement', async () => {
    const read = vi
      .fn(async () => ({ missing: [] as readonly string[] }))
      .mockResolvedValueOnce({ missing: ['Choisissez un compte.', 'Ajoutez une séance.'] });
    const { fixture, root, redraw } = await render(read);
    expect(root.querySelectorAll('[data-missing] li')).toHaveLength(2);
    expect(root.textContent).toContain('Choisissez un compte.');
    fixture.componentRef.setInput('revision', 1);
    await redraw();
    expect(read).toHaveBeenCalledTimes(2);
    expect(root.querySelector('[data-missing]')).toBeNull();
    expect(root.querySelector('[data-complete]')?.textContent).toContain('Rien ne manque');
  });

  it('un échec ne dit jamais « rien ne manque », et se réessaie', async () => {
    const read = vi
      .fn(async () => ({ missing: [] as readonly string[] }))
      .mockRejectedValueOnce(refusal('Base en maintenance.'));
    const { root, redraw } = await render(read);
    expect(root.textContent).toContain('Base en maintenance.');
    expect(root.querySelector('[data-complete]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await redraw();
    expect(root.querySelector('[data-complete]')).not.toBeNull();
  });
});
