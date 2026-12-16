import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { panelsDouble } from '../../receiving/__tests__/receipt-fixture';
import { deskDouble, queued, SHIPPED } from '../__tests__/transfer-fixture';
import { TransferArrivalCard } from './transfer-arrival-card';

describe('TransferArrivalCard', () => {
  it('montre l’écart, ce qui attend à part, et compte à la main', async () => {
    const { desk, provider } = deskDouble(SHIPPED);
    const panels = panelsDouble(true);
    TestBed.configureTestingModule({ providers: [provider, panels.provider] });
    const fixture = TestBed.createComponent(TransferArrivalCard);
    fixture.componentRef.setInput('transfer', SHIPPED);
    fixture.componentRef.setInput('editable', true);
    desk.waiting.set([queued('FS-A-M'), queued('376')]);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('6 pièces sur 7');
    expect(root.textContent).toContain('Il manque 1 pièce');
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('+ 1 en attente');
    expect(root.querySelector('[data-unplaced]')?.textContent).toContain('1 lecture');
    root.querySelector<HTMLButtonElement>('[data-correct]')?.click();
    await fixture.whenStable();
    expect(panels.open.mock.calls[0]?.[1].data).toMatchObject({
      phase: 'arrival',
      sku: 'FS-A-M',
      counted: 4,
    });
    expect(desk.refresh).toHaveBeenCalled();
  });
});
