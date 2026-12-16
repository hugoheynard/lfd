import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { countDeskDouble } from '../__tests__/count-fixture';
import { CountScanCard } from './count-scan-card';

const BINS = [
  { id: 'bin_a', code: 'A-03-2' },
  { id: 'bin_g', code: 'GENERAL' },
];

async function render(bins = BINS) {
  const { desk, provider } = countDeskDouble();
  TestBed.configureTestingModule({ providers: [provider] });
  const fixture = TestBed.createComponent(CountScanCard);
  fixture.componentRef.setInput('bins', bins);
  await fixture.whenStable();
  return { card: fixture.componentInstance, desk };
}

describe('CountScanCard', () => {
  it('sans adresse, refuse ; l’adresse scannée reste pour les pièces suivantes', async () => {
    const { card, desk } = await render();
    await card.scan('FS-A');
    expect(desk.say).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'refused' }));
    await card.scan('general');
    await card.scan('FS-A');
    await card.scan('FS-B');
    expect(desk.scan.mock.calls).toEqual([
      ['FS-A', BINS[1]],
      ['FS-B', BINS[1]],
    ]);
  });

  it('une seule adresse : on compte tout de suite', async () => {
    const { card, desk } = await render([{ id: 'bin_s', code: 'GENERAL' }]);
    await card.scan('FS-A');
    expect(desk.scan).toHaveBeenCalledWith('FS-A', { id: 'bin_s', code: 'GENERAL' });
  });
});
