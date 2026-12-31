import { TestBed } from '@angular/core/testing';
import type { StorefrontImage } from '@lfd/contracts';
import { sizedMedia } from '@lfd/front-ops/media-source';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { PickedMedia } from '../../pim/catalogue/library-picker/library-picker';
import { StorefrontDoorPanel } from './storefront-door-panel';

const DOOR: StorefrontImage = { url: 'https://media.test/porte.jpg', alt: { fr: 'La porte' } };

/** Le sélecteur de la médiathèque, joué : il rend ce qu'on lui dit de choisir. */
function setup(image: StorefrontImage | null, picked: readonly PickedMedia[] | undefined = []) {
  const opened: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (_component: unknown, config: { data: unknown }) => {
            opened.push(config.data);
            return { closed: Promise.resolve(picked) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(StorefrontDoorPanel);
  fixture.componentRef.setInput('image', image);
  const emitted: (StorefrontImage | null)[] = [];
  fixture.componentInstance.changed.subscribe((value) => emitted.push(value));
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const button = (label: string): HTMLButtonElement | undefined =>
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  return { fixture, root, emitted, opened, button };
}

describe('StorefrontDoorPanel', () => {
  it('sans photo : un fond uni annoncé, et le choix dans la médiathèque', async () => {
    const picked: PickedMedia[] = [
      {
        url: 'https://media.test/neuve.jpg',
        name: 'neuve.jpg',
        width: 2100,
        height: 900,
        bytes: 1000,
        contentType: 'image/jpeg',
        focal: { x: 0.1, y: 0.4 },
      },
    ];
    const { root, emitted, opened, button } = setup(null, picked);
    expect(root.textContent).toContain('la porte garde un fond uni');
    expect(root.querySelector('img')).toBeNull();
    button('Choisir dans la médiathèque')?.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(opened).toEqual([{ already: [], single: true }]);
    // Une image neuve repart sans alternative : celle de l'ancienne ne la décrit pas.
    // Son point focal, lui, vient de la médiathèque.
    expect(emitted).toEqual([
      { url: 'https://media.test/neuve.jpg', alt: null, focal: { x: 0.1, y: 0.4 } },
    ]);
  });

  it('nomme la porte et son vide par ses entrées — le même panneau sert la livraison', () => {
    const { fixture, root } = setup(null);
    fixture.componentRef.setInput('title', 'Porte livraison');
    fixture.componentRef.setInput('emptyCaption', 'Vide : la carte reprend la porte retrait.');
    fixture.detectChanges();
    expect(root.textContent).toContain('Porte livraison');
    expect(root.textContent).toContain('Vide : la carte reprend la porte retrait.');
    expect(root.textContent).not.toContain('Je passe la prendre');
  });

  it('avec photo : l’aperçu, son alternative, et « Retirer » rend `null`', () => {
    const { root, emitted, button } = setup(DOOR);
    const img = root.querySelector('img');
    expect(img?.getAttribute('src')).toBe(sizedMedia(DOOR.url, 720));
    expect(img?.getAttribute('alt')).toBe('La porte');
    button('Retirer')?.click();
    expect(emitted).toEqual([null]);
  });

  it('l’aperçu se recadre sur le point focal, comme la porte de la boutique', () => {
    const { root } = setup({ ...DOOR, focal: { x: 0.2, y: 0.8 } });
    expect(root.querySelector('img')?.style.objectPosition).toBe('20% 80%');
  });

  it('sans point focal, l’aperçu se recadre au centre', () => {
    const { root } = setup(DOOR);
    expect(root.querySelector('img')?.style.objectPosition).toBe('50% 50%');
  });

  it('écrire l’alternative rend la porte entière ; la vider la rend à `null`', () => {
    const { fixture, emitted } = setup(DOOR);
    const panel = fixture.componentInstance;
    panel['setAlt']('Le comptoir du Labo');
    panel['setAlt']('');
    expect(emitted).toEqual([
      { url: DOOR.url, alt: { fr: 'Le comptoir du Labo' } },
      { url: DOOR.url, alt: null },
    ]);
  });
});
