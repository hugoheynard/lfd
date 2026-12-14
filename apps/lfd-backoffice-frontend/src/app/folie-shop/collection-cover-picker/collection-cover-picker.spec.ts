import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { CollectionCoverPicker } from './collection-cover-picker';

describe('CollectionCoverPicker', () => {
  it('ferme sur l’adresse de l’image désignée', () => {
    const closed: (string | undefined)[] = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FoldPanelRef, useValue: { close: (value?: string) => closed.push(value) } },
      ],
    });
    const fixture = TestBed.createComponent(CollectionCoverPicker);
    fixture.componentRef.setInput('data', { collectionName: 'Nouveautés', currentUrl: null });
    fixture.detectChanges();
    fixture.componentInstance.pick({ url: 'https://cdn.test/capsule.jpg' });
    expect(closed).toEqual(['https://cdn.test/capsule.jpg']);
  });
});
