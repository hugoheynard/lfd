import { TestBed } from '@angular/core/testing';
import type { ShopGiftsView } from '@lfd/shop-contracts';
import { describe, expect, it } from 'vitest';

import { testOperation } from '../shop-catalogue.fixture';
import { OperationNotice } from '../operation-notice/operation-notice';
import { CIDER, provideGifts } from '../shop-gifts.fixture';
import { GiftNotice } from './gift-notice';

function said(
  offers: ShopGiftsView,
  scope: 'selection' | 'piece' | 'line',
  skus: readonly string[] = ['VIE-001'],
): string {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [GiftNotice],
    providers: [provideGifts(offers).provider],
  });
  const fixture = TestBed.createComponent(GiftNotice);
  fixture.componentRef.setInput('skus', skus);
  fixture.componentRef.setInput('scope', scope);
  fixture.detectChanges();
  return ((fixture.nativeElement as HTMLElement).textContent ?? '').trim();
}

describe('GiftNotice — l’annonce d’un cadeau', () => {
  it('un par article : dans la sélection, et sur la fiche', () => {
    expect(said([CIDER], 'selection')).toBe(
      'Offert pour chaque article de cette sélection : 1 × Cidre',
    );
    expect(said([CIDER], 'piece')).toBe('Offert pour chaque pièce : 1 × Cidre');
  });

  it('un par commande, ou un article au poids : « avec votre commande »', () => {
    const once = 'Offert avec votre commande : 1 × Cidre';
    expect(said([{ ...CIDER, rule: 'per_order' }], 'piece')).toBe(once);
    expect(said([CIDER], 'line')).toBe(once);
  });

  it('rien sans offre, ni sur un article qui n’y donne pas droit', () => {
    expect(said([], 'selection')).toBe('');
    expect(said([CIDER], 'piece', ['PAI-001'])).toBe('');
  });

  it('paraît dans l’encart de l’opération', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [OperationNotice],
      providers: [provideGifts([CIDER]).provider],
    });
    const fixture = TestBed.createComponent(OperationNotice);
    fixture.componentRef.setInput('operation', testOperation('open'));
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-gift-notice]')?.textContent,
    ).toContain('1 × Cidre');
  });
});
