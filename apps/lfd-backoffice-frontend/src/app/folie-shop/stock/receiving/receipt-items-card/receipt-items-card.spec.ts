import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ARTICLE, deskDouble, panelsDouble, queued, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptItemsCard } from './receipt-items-card';

async function render(editable = true) {
  const { desk, provider } = deskDouble();
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({ providers: [provider, panels.provider] });
  const fixture = TestBed.createComponent(ReceiptItemsCard);
  fixture.componentRef.setInput('receipt', RECEIPT);
  fixture.componentRef.setInput('editable', editable);
  await fixture.whenStable();
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    desk,
    open: panels.open,
  };
}

describe('ReceiptItemsCard', () => {
  it('distingue le compté du serveur de ce qui attend sur ce poste', async () => {
    const { fixture, root, desk } = await render();
    expect(root.textContent).toContain('Il manque 3 pièces');
    expect(root.querySelector('[data-waiting]')).toBeNull();
    desk.waiting.set([queued('FS-A-M'), queued('3760123456789')]);
    await fixture.whenStable();
    expect(root.querySelector('[data-waiting]')?.textContent).toContain('+ 1 en attente');
    expect(root.querySelector('[data-unplaced]')?.textContent).toContain('1 lecture');
  });

  it('corriger attend que la file soit vide, et dit pourquoi', async () => {
    const { fixture, root, desk } = await render();
    desk.holdsBack.set('1 lecture attend.');
    await fixture.whenStable();
    expect(root.querySelector<HTMLButtonElement>('[data-count-other]')?.disabled).toBe(true);
    expect(root.querySelector('[data-correct-held]')?.textContent).toContain('1 lecture attend.');
  });

  it('nomme l’article à côté de sa référence', async () => {
    const { root } = await render();
    expect(root.querySelector('tbody')?.textContent).toContain('T-shirt, M, Noir');
  });

  it('corrige le total de l’article, toutes commandes ensemble, puis relit', async () => {
    const { root, desk, open } = await render();
    root.querySelector<HTMLButtonElement>('[data-correct]')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    expect(open.mock.calls[0]?.[1].data).toEqual({
      receiptId: 'rcp_1',
      sku: 'FS-A-M',
      article: ARTICLE,
      good: 11,
      damaged: 1,
    });
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('en lecture seule, aucun geste', async () => {
    const { root } = await render(false);
    expect(root.querySelector('button')).toBeNull();
  });
});
