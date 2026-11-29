import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { KeyedPreview } from './keyed-preview';

/**
 * L'aperçu rangé sous sa saisie : il ne se montre que pour la saisie qui l'a
 * demandé, une réponse arrivée après un changement est jetée, et un échec se
 * dit avec la phrase du serveur, pour cette saisie seulement.
 */
describe('KeyedPreview', () => {
  it('ne lit rien tant que la saisie est incomplète', async () => {
    const key = signal<string | null>(null);
    const preview = new KeyedPreview<string>(key);
    let calls = 0;

    await preview.read(() => {
      calls += 1;
      return Promise.resolve('vu');
    }, 'illisible');

    expect(calls).toBe(0);
    expect(preview.view()).toBeNull();
  });

  it('montre l’aperçu de la saisie affichée, et le cache dès qu’elle change', async () => {
    const key = signal<string | null>('a');
    const preview = new KeyedPreview<string>(key);

    await preview.read(() => Promise.resolve('aperçu de a'), 'illisible');
    expect(preview.view()).toBe('aperçu de a');

    key.set('b');
    expect(preview.view()).toBeNull();
    key.set('a');
    expect(preview.view()).toBe('aperçu de a');
  });

  it('jette une réponse arrivée après un autre changement', async () => {
    const key = signal<string | null>('a');
    const preview = new KeyedPreview<string>(key);
    let release: (value: string) => void = () => undefined;

    const late = preview.read(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
      'illisible',
    );
    expect(preview.previewing()).toBe(true);
    key.set('b');
    expect(preview.previewing()).toBe(false);
    release('aperçu de a');
    await late;

    expect(preview.view()).toBeNull();
    key.set('a');
    expect(preview.view()).toBeNull();
  });

  it('dit l’échec avec la phrase du serveur, pour cette saisie seulement', async () => {
    const key = signal<string | null>('a');
    const preview = new KeyedPreview<string>(key);

    await preview.read(
      () =>
        Promise.reject(
          new HttpErrorResponse({ status: 400, error: { message: 'Un article est oublié.' } }),
        ),
      'illisible',
    );

    expect(preview.error()).toBe('Un article est oublié.');
    key.set('b');
    expect(preview.error()).toBeNull();
  });
});
