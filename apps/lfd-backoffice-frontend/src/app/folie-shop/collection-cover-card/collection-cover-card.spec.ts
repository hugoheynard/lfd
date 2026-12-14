import { TestBed } from '@angular/core/testing';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { CollectionsService } from '../data/collections.service';
import { CollectionCoverCard } from './collection-cover-card';

async function render(picked: string | undefined) {
  const setCover = vi.fn(async () => {});
  const open = vi.fn(() => ({ closed: Promise.resolve(picked) }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CollectionCoverCard],
    providers: [
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
      { provide: CollectionsService, useValue: { setCover } },
      { provide: FoldPanelHostService, useValue: { open } },
    ],
  });
  const fixture = TestBed.createComponent(CollectionCoverCard);
  fixture.componentRef.setInput('collectionId', 'col_1');
  fixture.componentRef.setInput('collectionName', 'Nouveautés');
  fixture.componentRef.setInput('coverUrl', 'https://cdn.test/old.jpg');
  fixture.componentRef.setInput('editable', true);
  fixture.detectChanges();
  await fixture.whenStable();
  return { card: fixture.componentInstance, setCover, open };
}

describe('CollectionCoverCard', () => {
  it('pose l’image choisie dans la médiathèque', async () => {
    const { card, setCover } = await render('https://cdn.test/new.jpg');
    card.choose();
    await vi.waitFor(() => {
      expect(setCover).toHaveBeenCalledWith('col_1', 'https://cdn.test/new.jpg');
    });
  });

  it('n’écrit rien quand on renonce', async () => {
    const { card, setCover, open } = await render(undefined);
    card.choose();
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(1);
    expect(setCover).not.toHaveBeenCalled();
  });

  it('retire la couverture', async () => {
    const { card, setCover } = await render(undefined);
    await card.remove();
    expect(setCover).toHaveBeenCalledWith('col_1', null);
  });
});
