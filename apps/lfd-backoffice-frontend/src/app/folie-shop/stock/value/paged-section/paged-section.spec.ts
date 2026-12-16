import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { PagedReading } from '../data/paged-reading';
import { PagedSection } from './paged-section';

const read = vi.fn(async () => ({ count: 120 }));

@Component({
  imports: [PagedSection],
  template: `<app-paged-section
    loadingMessage="Chargement…"
    failedTitle="Impossible de charger"
    [reading]="reading"
    ><p data-content>contenu</p></app-paged-section
  >`,
})
class Host {
  readonly reading = new PagedReading(read);
}

describe('PagedSection', () => {
  it('charge, puis montre le contenu et ses pages', async () => {
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    expect(root.textContent).toContain('Chargement…');
    await fixture.componentInstance.reading.restart();
    await settled(fixture);
    expect(root.querySelector('[data-content]')).not.toBeNull();
    expect(root.querySelector('fold-paginator')?.textContent).toContain('1–50 sur 120');
  });

  it('dit le refus du serveur, d’abord seul, puis à côté du contenu', async () => {
    const fixture = TestBed.createComponent(Host);
    const root = fixture.nativeElement as HTMLElement;
    const { reading } = fixture.componentInstance;
    read.mockRejectedValueOnce(httpRefusal('Inversez les deux dates.'));
    await reading.restart();
    await settled(fixture);
    expect(root.querySelector('fold-empty-state')?.textContent).toContain(
      'Inversez les deux dates.',
    );
    expect(root.querySelector('[data-content]')).toBeNull();
    await reading.restart();
    read.mockRejectedValueOnce(httpRefusal('Trop loin.'));
    await reading.open(2);
    await settled(fixture);
    expect(root.querySelector('[data-page-refused]')?.textContent).toContain('Trop loin.');
    expect(root.querySelector('[data-content]')).not.toBeNull();
  });
});
