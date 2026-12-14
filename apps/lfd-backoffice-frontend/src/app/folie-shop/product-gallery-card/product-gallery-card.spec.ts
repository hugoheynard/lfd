import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../notify.service';
import { ProductsService } from '../data/products.service';
import { movedImages, ProductGalleryCard } from './product-gallery-card';

describe('movedImages', () => {
  it('déplace une image, et ne rend rien hors des bornes ou sur place', () => {
    expect(movedImages(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(movedImages(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'c', 'b']);
    expect(movedImages(['a', 'b'], 0, -1)).toBeNull();
    expect(movedImages(['a', 'b'], 1, 1)).toBeNull();
  });
});

describe('ProductGalleryCard', () => {
  async function render(colourId: string | null) {
    const api = { setGallery: vi.fn(async () => {}), setColourImages: vi.fn(async () => {}) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ProductsService, useValue: api },
        { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(ProductGalleryCard);
    fixture.componentRef.setInput('productId', 'p_tshirt');
    fixture.componentRef.setInput('colourId', colourId);
    fixture.componentRef.setInput('name', colourId === null ? 'Générale' : 'Noir');
    fixture.componentRef.setInput('images', ['https://cdn.test/a.jpg', 'https://cdn.test/b.jpg']);
    fixture.componentRef.setInput('editable', true);
    await fixture.whenStable();
    return { card: fixture.componentInstance, api, root: fixture.nativeElement as HTMLElement };
  }

  it('réordonne au clavier la galerie générale, en l’envoyant entière', async () => {
    const { card, api, root } = await render(null);
    expect(root.querySelectorAll('[data-gallery-image]').length).toBe(2);
    expect(root.querySelectorAll('[data-reorder-handle]').length).toBe(2);
    await card.move(0, 1);
    expect(api.setGallery).toHaveBeenCalledWith('p_tshirt', [
      'https://cdn.test/b.jpg',
      'https://cdn.test/a.jpg',
    ]);
  });

  it('retire une image de la galerie d’une couleur par la route de la couleur', async () => {
    const { card, api } = await render('c_noir');
    await card.remove(0);
    expect(api.setColourImages).toHaveBeenCalledWith('p_tshirt', 'c_noir', [
      'https://cdn.test/b.jpg',
    ]);
    expect(api.setGallery).not.toHaveBeenCalled();
  });
});
