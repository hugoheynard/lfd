import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferScanPhase } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { BINS, deskDouble, PREPARED } from '../__tests__/transfer-fixture';
import { TransferScanCard } from './transfer-scan-card';

async function render(phase: FolieShopTransferScanPhase) {
  const { desk, provider } = deskDouble(PREPARED);
  TestBed.configureTestingModule({ providers: [provider] });
  const fixture = TestBed.createComponent(TransferScanCard);
  fixture.componentRef.setInput('phase', phase);
  fixture.componentRef.setInput('bins', BINS);
  await fixture.whenStable();
  return { fixture, card: fixture.componentInstance, desk };
}

describe('TransferScanCard', () => {
  it('au prélèvement, demande l’adresse d’abord, puis la garde d’une pièce à l’autre', async () => {
    const { fixture, card, desk } = await render('picking');
    await card.scan('FS-A-M');
    expect(desk.scan).not.toHaveBeenCalled();
    expect(desk.say.mock.calls[0]?.[0].tone).toBe('refused');
    await card.scan('a-03-2');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('prise en A-03-2');
    await card.scan('FS-A-M');
    await card.scan('376');
    expect(desk.scan.mock.calls).toEqual([
      ['FS-A-M', 'bin_a'],
      ['376', 'bin_a'],
    ]);
  });

  it('à l’arrivée, une pièce se compte sans adresse, abîmée ou non', async () => {
    const { fixture, card, desk } = await render('arrival');
    await card.scan('GENERAL');
    expect(desk.scan).toHaveBeenCalledWith('GENERAL', null);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-damaged-note]')?.textContent).toContain('quarantaine');
  });
});
