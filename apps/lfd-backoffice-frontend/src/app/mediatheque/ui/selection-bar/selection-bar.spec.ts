import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
  LibraryMediaView,
  MediaDetailsPayload,
  MediaLibraryPageView,
} from '@lfd/pim-contracts';
import { describe, expect, it } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { MediaImagesApi } from '../../data/media-images-api';
import { MediaTagsApi } from '../../data/media-tags-api';
import { BatchTagging } from '../../gestures/batch-tagging';
import { ALL_MEDIA } from '../../rules/media-feed-url';
import { ImageSelection } from '../../state/image-selection';
import { MediaFeedStore } from '../../state/media-feed';
import { TagPaletteStore } from '../../state/tag-palette';

import { SelectionBar } from './selection-bar';

function image(url: string, tags: readonly string[] = []): LibraryMediaView {
  return {
    url,
    name: `nom ${url}`,
    uses: 0,
    tags,
    alt: { fr: `Description de ${url}` },
    focal: { x: 0.2, y: 0.8 },
    width: null,
    height: null,
    bytes: null,
    contentType: null,
    depositedAt: '2026-09-23T08:00:00.000Z',
    series: null,
    palette: null,
  };
}

class FakeApi {
  items = [image('a', ['four']), image('b'), image('c', ['noël'])];
  readonly described: MediaDetailsPayload[] = [];
  readonly refused = new Set<string>();
  vocabularyReads = 0;

  page(): Promise<MediaLibraryPageView> {
    return Promise.resolve({ items: this.items, total: this.items.length, next: null });
  }
  describe(details: MediaDetailsPayload): Promise<void> {
    if (this.refused.has(details.url)) {
      return Promise.reject(new Error('refus'));
    }
    this.described.push(details);
    return Promise.resolve();
  }
  tags(): Promise<readonly []> {
    this.vocabularyReads += 1;
    return Promise.resolve([]);
  }
}

class FakeNotify {
  readonly said: string[] = [];
  readonly refusals: unknown[] = [];
  success(message: string): void {
    this.said.push(message);
  }
  info(message: string): void {
    this.said.push(message);
  }
  refused(error: unknown): void {
    this.refusals.push(error);
  }
}

async function mount() {
  const api = new FakeApi();
  const notify = new FakeNotify();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      BatchTagging,
      ImageSelection,
      MediaFeedStore,
      TagPaletteStore,
      { provide: MediaImagesApi, useValue: api },
      { provide: MediaTagsApi, useValue: api },
      { provide: NotifyService, useValue: notify },
    ],
  });
  const feed = TestBed.inject(MediaFeedStore);
  await feed.restart(ALL_MEDIA);
  const fixture = TestBed.createComponent(SelectionBar);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const button = (text: string): HTMLButtonElement | undefined =>
    [...root.querySelectorAll('button')].find((entry) => entry.textContent?.includes(text));
  const type = async (text: string): Promise<void> => {
    const field = root.querySelector('input');
    if (field === null) throw new Error('champ absent');
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  };
  return {
    api,
    notify,
    feed,
    fixture,
    root,
    button,
    type,
    selection: TestBed.inject(ImageSelection),
  };
}

describe('la barre de sélection', () => {
  it('ne montre pas de champ tant que rien n’est coché', async () => {
    const { root, button } = await mount();
    expect(root.querySelector('input')).toBeNull();
    expect(button('Sélectionner les images affichées')).toBeDefined();
  });

  it('ajoute les mots à toutes les images cochées, sans rien effacer d’autre', async () => {
    const { api, notify, feed, fixture, button, type, selection } = await mount();
    button('Sélectionner les images affichées')?.click();
    await fixture.whenStable();
    // Sans Entrée : le mot écrit part quand même.
    await type(' Noël ');
    button('Poser sur 3 images')?.click();
    await fixture.whenStable();
    await expect.poll(() => selection.count()).toBe(0);
    await expect.poll(() => notify.said).toEqual(['« noël » : posé sur 3 images']);

    // « c » le portait déjà : aucun appel pour elle.
    expect(api.described).toEqual([
      {
        url: 'a',
        name: 'nom a',
        tags: ['four', 'noël'],
        alt: { fr: 'Description de a' },
        focal: { x: 0.2, y: 0.8 },
      },
      {
        url: 'b',
        name: 'nom b',
        tags: ['noël'],
        alt: { fr: 'Description de b' },
        focal: { x: 0.2, y: 0.8 },
      },
    ]);
    expect(feed.items().map((item) => item.tags)).toEqual([['four', 'noël'], ['noël'], ['noël']]);
    expect(api.vocabularyReads).toBe(1);
  });

  it('un refus n’arrête pas les autres, et l’image refusée reste cochée', async () => {
    const { api, notify, feed, selection } = await mount();
    api.refused.add('a');
    selection.all();

    expect(await TestBed.inject(BatchTagging).apply(['four à bois'])).toBe(false);

    expect(selection.images().map((item) => item.url)).toEqual(['a']);
    expect(feed.items()[0]?.tags).toEqual(['four']);
    expect(notify.refusals).toHaveLength(1);
    expect(notify.said).toEqual([
      '« four à bois » : posé sur 2 images',
      'Restées cochées, à reprendre : 1 image',
    ]);
  });

  it('oublie la sélection quand le fil repart sous un autre filtre', async () => {
    const { feed, selection } = await mount();
    selection.set('a', true);
    expect(selection.count()).toBe(1);

    await feed.restart({ ...ALL_MEDIA, q: 'pain' });

    expect(selection.count()).toBe(0);
  });

  it('ne compte plus une image retirée du fonds', async () => {
    const { feed, selection } = await mount();
    selection.all();
    feed.drop('b');
    expect(selection.count()).toBe(2);
  });
});
