import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { ProductImagePicker } from './product-image-picker';

describe('ProductImagePicker', () => {
  it("ferme sur l'adresse de l'image désignée", () => {
    const closed: (string | undefined)[] = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FoldPanelRef, useValue: { close: (value?: string) => closed.push(value) } },
      ],
    });
    const fixture = TestBed.createComponent(ProductImagePicker);
    fixture.componentRef.setInput('data', { galleryName: 'Noir' });
    fixture.detectChanges();
    fixture.componentInstance['pick']({ url: 'https://cdn.test/tshirt-noir.jpg' });
    expect(closed).toEqual(['https://cdn.test/tshirt-noir.jpg']);
  });
});
