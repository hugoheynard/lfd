import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { Reading } from '../data/reading';
import { ReadingSection } from './reading-section';

const read = vi.fn(async () => 'lu');

@Component({
  imports: [ReadingSection],
  template: `<app-reading-section
    loadingMessage="Chargement…"
    failedTitle="Impossible de charger"
    [reading]="reading"
    ><p data-content>contenu</p></app-reading-section
  >`,
})
class Host {
  readonly reading = new Reading(read);
}

describe('ReadingSection', () => {
  it('charge, dit le refus du serveur, puis montre le contenu', async () => {
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(root.textContent).toContain('Chargement…');
    read.mockRejectedValueOnce(httpRefusal('Cette saison n’existe pas.'));
    await fixture.componentInstance.reading.restart();
    await settled(fixture);
    expect(root.textContent).toContain('Cette saison n’existe pas.');
    expect(root.querySelector('[data-content]')).toBeNull();
    root.querySelector<HTMLButtonElement>('[data-retry]')?.click();
    await settled(fixture);
    expect(root.querySelector('[data-content]')).not.toBeNull();
  });
});
