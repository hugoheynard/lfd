import { TestBed } from '@angular/core/testing';
import type { LineOptionMention } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { OptionMention } from './option-mention';

function render(quantity: number, options?: readonly LineOptionMention[]): HTMLElement {
  const fixture = TestBed.createComponent(OptionMention);
  fixture.componentRef.setInput('line', { quantity, saleUnit: 'piece', options });
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('les options au poste', () => {
  it('dit « Tranchage : 2 × tranché »', () => {
    const el = render(4, [{ groupName: 'Tranchage', choiceLabel: 'tranché', quantity: 2 }]);
    expect(el.textContent).toContain('Tranchage : 2 × tranché');
  });

  it('ne dit rien sans option', () => {
    expect(render(4, []).querySelector('[data-option-mention]')).toBeNull();
    expect(render(4).querySelector('[data-option-mention]')).toBeNull();
  });
});
