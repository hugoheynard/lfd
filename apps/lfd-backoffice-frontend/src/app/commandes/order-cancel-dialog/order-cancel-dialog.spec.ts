import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { OrderCancelDialog, type OrderCancelDialogData } from './order-cancel-dialog';

function mount(over: Partial<OrderCancelDialogData> = {}) {
  const cancel = vi.fn(over.cancel ?? (() => Promise.resolve<string | null>(null)));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [{ provide: FoldPanelRef, useValue: new FoldPanelRef(1, close) }],
  });
  const fixture = TestBed.createComponent(OrderCancelDialog);
  fixture.componentRef.setInput('data', {
    orderNumber: 'ORD-48',
    voucherSentence: null,
    refundSentence: null,
    ...over,
    cancel,
  });
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  const press = async (selector: string): Promise<void> => {
    host.querySelector<HTMLButtonElement>(selector)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const write = (reason: string): void => {
    fixture.componentInstance['reason'].set(reason);
    fixture.detectChanges();
  };
  return { host, cancel, close, press, write };
}

const CONFIRM = '[data-cancel-confirm]';

describe('La fenêtre d’annulation d’une commande', () => {
  it('nomme la commande, et dit le bon puis le remboursement', () => {
    const { host } = mount({ voucherSentence: 'Le bon sera rendu.', refundSentence: 'Remboursé.' });
    expect(host.textContent).toContain('Annuler la commande ORD-48');
    expect(host.textContent).toContain('définitive');
    const callouts = [...host.querySelectorAll('[data-cancel-voucher], [data-cancel-refund]')];
    expect(callouts.map((node) => node.textContent?.trim())).toEqual([
      'Le bon sera rendu.',
      'Remboursé.',
    ]);
  });

  it('refuse de confirmer sans motif, et le dit', async () => {
    const { host, cancel, press, write } = mount();
    write('   ');
    await press(CONFIRM);
    expect(cancel).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Le motif est obligatoire.');
  });

  it('accepte 500 caractères, en refuse 501', async () => {
    const { cancel, press, write } = mount();
    write('x'.repeat(501));
    await press(CONFIRM);
    expect(cancel).not.toHaveBeenCalled();
    write('x'.repeat(500));
    await press(CONFIRM);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('envoie le motif nettoyé, puis se ferme', async () => {
    const { cancel, close, press, write } = mount();
    write('  Commande passée en double  ');
    await press(CONFIRM);
    expect(cancel).toHaveBeenCalledWith('Commande passée en double');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('un refus se lit dans la fenêtre, qui reste ouverte', async () => {
    const { host, close, press, write } = mount({
      cancel: () => Promise.resolve('Cette commande est déjà annulée.'),
    });
    write('Doublon');
    await press(CONFIRM);
    expect(host.querySelector('[data-cancel-error]')?.textContent).toContain('déjà annulée');
    expect(close).not.toHaveBeenCalled();
  });

  it('« Garder la commande » ferme sans rien annuler', async () => {
    const { cancel, close, press } = mount();
    await press('[data-cancel-keep]');
    expect(close).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });
});
