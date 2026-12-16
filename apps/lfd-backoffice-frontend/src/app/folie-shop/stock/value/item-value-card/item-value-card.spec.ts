import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { TEE } from '../__tests__/value-fixture';
import { StockValueService } from '../data/stock-value.service';
import { ItemValueCard } from './item-value-card';

async function render(item: Readonly<Record<string, unknown>> | Error) {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: StockValueService,
        useValue: {
          item: async (sku: string) => {
            if (item instanceof Error) {
              throw item;
            }
            return { sku, article: TEE, pieces: 0, valueMillicents: '0', locations: [], ...item };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ItemValueCard);
  fixture.componentRef.setInput('sku', 'FS-A-M');
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('ItemValueCard', () => {
  it('dit le coût d’une pièce et la valeur en stock', async () => {
    const root = await render({
      pieces: 3,
      valueMillicents: '3703500',
      averageMillicents: '1234500',
    });
    expect(root.textContent).toMatch(/Coût d’une pièce.*12,35/su);
    expect(root.textContent).toMatch(/37,04.*3 pièces/su);
  });

  it('sans pièce, dit le dernier coût connu ; sans coût, n’invente pas zéro', async () => {
    expect((await render({ averageMillicents: '1000000' })).textContent).toContain(
      'Dernier coût connu',
    );
    TestBed.resetTestingModule();
    const unvalued = await render({ averageMillicents: null });
    expect(unvalued.querySelector('[data-unvalued]')).not.toBeNull();
    expect(unvalued.textContent).not.toContain('0,00');
  });

  it('dit l’échec', async () => {
    expect((await render(new Error('hors ligne'))).textContent).toContain(
      'Impossible de lire la valeur',
    );
  });
});
