import { TestBed } from '@angular/core/testing';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PosterPicker } from '../poster-picker/poster-picker';
import { PosterField } from './poster-field';

async function render(picked: string | undefined) {
  const open = vi.fn(() => ({ closed: Promise.resolve(picked) }));
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelHostService, useValue: { open } }],
  });
  const fixture = TestBed.createComponent(PosterField);
  fixture.componentRef.setInput('url', 'https://cdn.test/old.jpg');
  await fixture.whenStable();
  return { field: fixture.componentInstance, open };
}

describe('PosterField', () => {
  it('ouvre la médiathèque par-dessus, et prend l’image choisie', async () => {
    const { field, open } = await render('https://cdn.test/new.jpg');
    await field.choose();
    expect(open).toHaveBeenCalledExactlyOnceWith(PosterPicker, {
      stack: true,
      data: { currentUrl: 'https://cdn.test/old.jpg', title: 'Choisir une affiche' },
    });
    expect(field.url()).toBe('https://cdn.test/new.jpg');
  });

  it('fermé sans choix, l’affiche reste', async () => {
    const { field } = await render(undefined);
    await field.choose();
    expect(field.url()).toBe('https://cdn.test/old.jpg');
  });
});
