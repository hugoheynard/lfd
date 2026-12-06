import { TestBed } from '@angular/core/testing';
import type { WithoutMoneyRegime } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { euros } from '../../../comptabilite/invoice-dossier-format';
import { WithoutMoneyRecap } from './without-money-recap';

function render(
  regime: WithoutMoneyRegime,
  inputs: { before?: number | null; after: number; afterWhat?: string },
): HTMLElement {
  TestBed.configureTestingModule({ imports: [WithoutMoneyRecap] });
  const fixture = TestBed.createComponent(WithoutMoneyRecap);
  fixture.componentRef.setInput('regime', regime);
  if (inputs.before !== undefined) {
    fixture.componentRef.setInput('valueBeforeCents', inputs.before);
  }
  fixture.componentRef.setInput('valueAfterCents', inputs.after);
  if (inputs.afterWhat !== undefined) {
    fixture.componentRef.setInput('afterWhat', inputs.afterWhat);
  }
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/** Le récapitulatif d'un geste sur une commande offerte ou interne : sans argent, avec sa valeur. */
describe('WithoutMoneyRecap', () => {
  it('une offerte : dit « sans argent » et la valeur offerte, avant et après', () => {
    const page = render('offered', { before: 2_015, after: 1_593 });

    expect(page.querySelector('[data-without-money-sentence]')?.textContent).toContain(
      'rien n’est facturé ni encaissé',
    );
    expect(page.textContent).toContain('Valeur offerte, bon remis');
    expect(page.textContent).toContain('Valeur offerte, bon corrigé');
    expect(page.querySelector('[data-without-money-before]')?.textContent).toBe(
      `${euros(2_015)} TTC`,
    );
    expect(page.querySelector('[data-without-money-after]')?.textContent).toBe(
      `${euros(1_593)} TTC`,
    );
    expect(page.textContent).not.toContain('récapitulatif du restaurant');
  });

  it('une interne : annonce le récapitulatif du restaurant à réémettre, sans dire « offerte »', () => {
    const page = render('in_house', { before: 2_015, after: 1_593 });

    expect(page.textContent).toContain('le récapitulatif du restaurant sera à réémettre');
    expect(page.textContent).toContain('Valeur, bon remis');
    expect(page.textContent).not.toContain('offerte');
  });

  it('un complément : une seule valeur, ce que le complément vaut', () => {
    const page = render('offered', { after: 359, afterWhat: 'le complément' });

    expect(page.querySelector('[data-without-money-before]')).toBeNull();
    expect(page.textContent).toContain('Valeur offerte, le complément');
    expect(page.querySelector('[data-without-money-after]')?.textContent).toBe(`${euros(359)} TTC`);
  });
});
