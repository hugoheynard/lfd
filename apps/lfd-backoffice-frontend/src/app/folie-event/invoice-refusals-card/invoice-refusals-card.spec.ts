import { TestBed } from '@angular/core/testing';
import type { FolieEventInvoiceRefusalView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, settle } from '../__tests__/fixtures';
import { invoiceRefusal } from '../__tests__/report-fixtures';
import { RefundsService } from '../data/refunds.service';
import { InvoiceRefusalsCard } from './invoice-refusals-card';

const ONE = invoiceRefusal('p_1');

async function render(first: () => Promise<readonly FolieEventInvoiceRefusalView[]>, write = true) {
  const invoiceRefusals = vi.fn((_id: string) => first());
  const retryInvoice = vi.fn(async (_id: string) => undefined);
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: RefundsService, useValue: { invoiceRefusals, retryInvoice } }],
  });
  const fixture = TestBed.createComponent(InvoiceRefusalsCard);
  fixture.componentRef.setInput('eventId', 'ev_1');
  fixture.componentRef.setInput('canWrite', write);
  const redraw = async () => {
    await fixture.whenStable();
    await settle();
    await fixture.whenStable();
  };
  await redraw();
  const root = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;
  const card = fixture.componentInstance;
  return { card, root, text, redraw, invoiceRefusals, retryInvoice, notify };
}

describe('InvoiceRefusalsCard', () => {
  it('absente quand aucune facture n’est refusée', async () => {
    const { root } = await render(async () => []);
    expect(root.querySelector('fold-card')).toBeNull();
  });

  it('un échec de lecture se dit, et se réessaie', async () => {
    const { root, text, redraw } = await render(
      vi.fn(async () => [ONE]).mockRejectedValueOnce(refusal('Panne.')),
    );
    expect(text('[data-unreadable]')).toContain('n’ont pas pu être lues');
    root.querySelector<HTMLButtonElement>('[data-reload]')?.click();
    await redraw();
    expect(text('tbody')).toContain('Acheteur p_1');
    expect(text('[data-unreadable]')).toBeNull();
  });

  it('montre l’acheteur, le montant, ce qui manque et les essais ; sans le droit, pas de geste', async () => {
    const { root, text } = await render(
      async () => [invoiceRefusal('p_1', { attempts: 4 })],
      false,
    );
    const row = text('tbody')?.replace(/\s/gu, ' ');
    expect(row).toContain('Acheteur p_1');
    expect(row).toContain('30,00 €');
    expect(row).toContain('n’a pas d’IBAN');
    expect(row).toContain('4');
    expect(root.querySelector('[data-retry-invoice]')).toBeNull();
  });

  it('ne dit « émise » qu’une fois la commande sortie de la liste', async () => {
    const { root, redraw, retryInvoice, invoiceRefusals, notify } = await render(async () => [ONE]);
    invoiceRefusals.mockResolvedValueOnce([]);
    root.querySelector<HTMLButtonElement>('[data-retry-invoice]')?.click();
    await redraw();
    expect(retryInvoice).toHaveBeenCalledExactlyOnceWith('p_1');
    expect(notify.success).toHaveBeenCalledExactlyOnceWith('Facture émise pour Acheteur p_1.');
    expect(root.querySelector('fold-card')).toBeNull();
  });

  it('acceptée mais encore dans la liste : montre les raisons à jour, pas un succès', async () => {
    const { card, text, redraw, invoiceRefusals, notify } = await render(async () => [ONE]);
    invoiceRefusals.mockResolvedValueOnce([
      invoiceRefusal('p_1', { attempts: 2, reasons: ['Le SIREN est invalide.'] }),
    ]);
    await card.retry(ONE);
    await redraw();
    expect(notify.success).not.toHaveBeenCalled();
    expect(text('[data-outcome]')).toContain('encore refusée. Le SIREN est invalide.');
    expect(text('tbody')).toContain('Le SIREN est invalide.');
  });

  it('refusée par le serveur : ses mots, et la liste est relue', async () => {
    const { card, text, redraw, retryInvoice, invoiceRefusals, notify } = await render(async () => [
      ONE,
    ]);
    retryInvoice.mockRejectedValueOnce(refusal('Encore refusée : le SIREN est invalide.'));
    await card.retry(ONE);
    await redraw();
    expect(text('[data-outcome]')).toContain('Acheteur p_1 : Encore refusée : le SIREN');
    expect(invoiceRefusals).toHaveBeenCalledTimes(2);
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('une relecture qui échoue ne dit pas « émise »', async () => {
    const { card, text, redraw, invoiceRefusals, notify } = await render(async () => [ONE]);
    invoiceRefusals.mockRejectedValueOnce(refusal('Panne.'));
    await card.retry(ONE);
    await redraw();
    expect(notify.success).not.toHaveBeenCalled();
    expect(text('[data-unreadable]')).toContain('état d’avant');
  });

  it('un double clic ne part qu’une fois', async () => {
    const { card, retryInvoice } = await render(async () => [ONE]);
    await Promise.all([card.retry(ONE), card.retry(ONE)]);
    expect(retryInvoice).toHaveBeenCalledOnce();
  });
});
