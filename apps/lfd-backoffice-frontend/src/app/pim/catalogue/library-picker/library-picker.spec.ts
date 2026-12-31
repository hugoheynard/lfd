import { TestBed } from '@angular/core/testing';
import type { LibraryMediaView, MediaLibraryPageView } from '@lfd/pim-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { MediaImagesApi } from '../../../mediatheque/data/media-images-api';
import type { MediaPageRequest } from '../../../mediatheque/rules/media-page-request';
import { LibraryPicker, type LibraryPickerData, type PickedMedia } from './library-picker';

/**
 * Le sélecteur désigne, il ne dépose pas. Ce qu'on tient ici : l'ordre des
 * désignations est rendu tel quel, et en mode `single` une désignation
 * REMPLACE la précédente — l'image d'une info de vitrine est une seule image.
 */
function image(url: string, focal: LibraryMediaView['focal'] = null): LibraryMediaView {
  return {
    url,
    name: url,
    tags: [],
    alt: { fr: url },
    focal,
    uses: 0,
    depositedAt: '2026-01-01T00:00:00.000Z',
    series: null,
    palette: null,
    width: 800,
    height: 600,
    bytes: 1000,
    contentType: 'image/jpeg',
  };
}

async function setup(
  data: LibraryPickerData,
  pages: MediaLibraryPageView[] = [{ items: [image('a'), image('b')], total: 2, next: null }],
) {
  const closed: (readonly PickedMedia[] | undefined)[] = [];
  const requests: MediaPageRequest[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: FoldPanelRef,
        useValue: { close: (value?: readonly PickedMedia[]) => closed.push(value) },
      },
      {
        provide: MediaImagesApi,
        useValue: {
          page: async (request: MediaPageRequest) => {
            requests.push(request);
            return pages.shift() ?? { items: [], total: 0, next: null };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(LibraryPicker);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  const picker = fixture.componentInstance;
  await vi.waitFor(() => expect(picker['loading']()).toBe(false));
  return { fixture, picker, closed, requests };
}

describe('LibraryPicker', () => {
  it('plusieurs : rend les images dans l’ordre des désignations', async () => {
    const { picker, closed } = await setup({ already: [] });
    picker['toggle']('b');
    picker['toggle']('a');
    picker['confirm']();
    expect(closed[0]?.map((picked) => picked.url)).toEqual(['b', 'a']);
  });

  it('une seule : désigner remplace la désignation précédente', async () => {
    const { picker, closed } = await setup({ already: [], single: true });
    picker['toggle']('a');
    picker['toggle']('b');
    picker['confirm']();
    expect(closed[0]?.map((picked) => picked.url)).toEqual(['b']);
  });

  it('ne rend jamais de texte alternatif : le porteur décide du sien', async () => {
    const { picker, closed } = await setup({ already: [], single: true });
    picker['toggle']('a');
    picker['confirm']();
    expect(closed[0]?.[0]).not.toHaveProperty('alt');
  });

  it('rend le point focal posé à la médiathèque — la vitrine le recopie (L10)', async () => {
    const { picker, closed } = await setup({ already: [], single: true }, [
      { items: [image('a', { x: 0.2, y: 0.8 }), image('b')], total: 2, next: null },
    ]);
    picker['toggle']('a');
    picker['confirm']();
    expect(closed[0]?.[0]?.focal).toEqual({ x: 0.2, y: 0.8 });
  });

  it('lit la suite par CURSEUR, jamais par décalage', async () => {
    const { picker, requests } = await setup({ already: [] }, [
      { items: [image('a')], total: 2, next: 'c1' },
      { items: [image('b')], total: 2, next: null },
    ]);
    expect(picker['hasMore']()).toBe(true);

    await picker['more']();

    expect(picker['images']().map((kept) => kept.url)).toEqual(['a', 'b']);
    expect(requests.map((request) => request.after)).toEqual([undefined, 'c1']);
    expect(requests.some((request) => 'offset' in request)).toBe(false);
    expect(picker['hasMore']()).toBe(false);
  });

  it('affiche la vignette réduite, et rend l’URL d’origine', async () => {
    // Régression : la grille chargeait les originaux, plusieurs Mo par tuile.
    const url = 'https://media.test/images/a.jpg';
    const { fixture, picker, closed } = await setup({ already: [] }, [
      { items: [image(url)], total: 1, next: null },
    ]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.tile img')?.getAttribute('src')).toContain(
      '/cdn-cgi/image/width=360,',
    );

    picker['toggle'](url);
    picker['confirm']();
    expect(closed[0]?.[0]?.url).toBe(url);
  });

  it('garde une image désignée quand une recherche la sort de la grille', async () => {
    // Régression : « Ajouter (2) » n'ajoutait que l'image encore affichée.
    const { picker, closed } = await setup({ already: [] }, [
      { items: [image('a')], total: 1, next: null },
      { items: [image('b')], total: 1, next: null },
    ]);
    picker['toggle']('a');
    await picker['searchFor']('b');
    picker['toggle']('b');
    picker['confirm']();
    expect(closed[0]?.map((picked) => picked.url)).toEqual(['a', 'b']);
  });

  it('une recherche repart du début, sans curseur', async () => {
    const { picker, requests } = await setup({ already: [] }, [
      { items: [image('a')], total: 2, next: 'c1' },
      { items: [image('z')], total: 1, next: null },
    ]);
    picker['search'].set('croissant');

    await picker['research']();

    expect(requests.at(-1)).toEqual({ limit: 100, q: 'croissant' });
    expect(picker['images']().map((kept) => kept.url)).toEqual(['z']);
    expect(picker['hasMore']()).toBe(false);
  });
});
