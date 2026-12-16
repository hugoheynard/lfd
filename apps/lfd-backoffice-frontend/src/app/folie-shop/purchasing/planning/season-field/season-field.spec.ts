import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { SEASON_ROW } from '../__tests__/planning-fixture';
import { SeasonList } from '../data/season-list';
import { SeasonsService } from '../data/seasons.service';
import { SeasonField } from './season-field';

async function render(list = vi.fn(async () => [SEASON_ROW]), seasonId = 'sea_1') {
  TestBed.configureTestingModule({ providers: [{ provide: SeasonsService, useValue: { list } }] });
  const seasons = TestBed.runInInjectionContext(() => new SeasonList());
  const fixture = TestBed.createComponent(SeasonField);
  fixture.componentRef.setInput('list', seasons);
  fixture.componentRef.setInput('seasonId', seasonId);
  fixture.componentRef.setInput('current', { id: 'sea_0', code: 'AH26' });
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, list };
}

describe('SeasonField', () => {
  it('montre la saison choisie, même archivée depuis', async () => {
    expect((await render()).root.textContent).toContain('PE27');
    TestBed.resetTestingModule();
    const { root } = await render(undefined, 'sea_0');
    expect(root.textContent).toContain('AH26 (archivée)');
  });

  it('dit la panne et se relit', async () => {
    const { fixture, root, list } = await render(
      vi.fn(async () => [SEASON_ROW]).mockRejectedValueOnce(new Error('réseau')),
    );
    root.querySelector<HTMLButtonElement>('[data-seasons-failed] button')?.click();
    await settled(fixture);
    expect(list).toHaveBeenCalledTimes(2);
    expect(root.querySelector('fold-listbox')).not.toBeNull();
  });
});
