import { TestBed } from '@angular/core/testing';
import type { InvoiceDossierInvoiceView, InvoiceDossierLineView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { dossier } from '../../__tests__/invoice-dossier-fixture';
import { DossierInvoice } from './dossier-invoice';

/** La facture du dossier dit le poids comme la facture émise (plan vente au poids, § 3 bis). */
function render(invoice: InvoiceDossierInvoiceView): HTMLElement {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [DossierInvoice] });
  const fixture = TestBed.createComponent(DossierInvoice);
  fixture.componentRef.setInput('invoice', invoice);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('DossierInvoice — les quantités', () => {
  it('dit « 1,250 kg » pour une ligne au poids et « 3 » pour une ligne de pièces', () => {
    const base = dossier().invoice;
    const [pain] = base.lines;
    if (pain === undefined) {
      throw new TypeError('la fixture du dossier porte une ligne de pain');
    }
    const gravlax: InvoiceDossierLineView = {
      ...pain,
      sku: 'GRAV-1',
      label: 'Saumon gravlax',
      unitCode: 'KGM',
      quantityThousandths: 1_250,
    };

    const text = render({ ...base, lines: [...base.lines, gravlax] }).textContent ?? '';

    expect(text).toContain('1,250 kg');
    expect(text).not.toContain('1250');
    expect(text).not.toContain('3000');
  });
});

describe('DossierInvoice — les promotions', () => {
  it('dit sous le produit le prix brut avant la promotion, et son nom, comme la facture émise', () => {
    const base = dossier().invoice;
    const [pain] = base.lines;
    if (pain === undefined) {
      throw new TypeError('la fixture du dossier porte une ligne de pain');
    }
    const promoted: InvoiceDossierLineView = {
      ...pain,
      priceDiscount: { grossUnitPriceMillicents: 1_100_000, labels: ['Rentrée'] },
    };

    const el = render({ ...base, lines: [promoted] });
    const note = el.querySelector('[data-price-discount]')?.textContent ?? '';

    expect(note).toContain('Prix brut HT');
    expect(note).toContain('11,00');
    expect(note).toContain('promotion Rentrée');
  });

  it('une ligne sans promotion ne dit rien de plus', () => {
    expect(render(dossier().invoice).querySelector('[data-price-discount]')).toBeNull();
  });
});

describe('DossierInvoice — le cadeau d’une commande', () => {
  it('le dit « Offert », avec sa valeur quand elle est connue, à côté de la ligne payée', () => {
    const base = dossier().invoice;
    const [pain] = base.lines;
    if (pain === undefined) {
      throw new TypeError('la fixture du dossier porte une ligne de pain');
    }
    const offered: InvoiceDossierLineView = {
      ...pain,
      unitPriceMillicents: 0,
      amountCents: 0,
      gift: true,
    };
    const valued: InvoiceDossierLineView = {
      ...offered,
      priceDiscount: { grossUnitPriceMillicents: 1_100_000, labels: ['Offert'] },
    };

    const el = render({ ...base, lines: [pain, offered, valued] });
    const said = [...el.querySelectorAll('[data-gift]')].map((one) => one.textContent ?? '');

    expect(said).toHaveLength(2);
    expect(said[0]).toBe('Offert');
    expect(said[1]).toContain('11,00');
    expect(el.querySelector('[data-price-discount]')).toBeNull();
  });
});
