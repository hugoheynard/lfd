import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { CURRENCIES } from '../__tests__/purchasing-fixture';
import { CurrencyList } from '../data/currency-list';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
import { CurrencyField } from './currency-field';

async function render(currencies = vi.fn(async () => CURRENCIES)) {
  TestBed.configureTestingModule({
    providers: [{ provide: PurchasingReferencesService, useValue: { currencies } }],
  });
  const list = TestBed.runInInjectionContext(() => new CurrencyList());
  const fixture = TestBed.createComponent(CurrencyField);
  fixture.componentRef.setInput('list', list);
  fixture.componentRef.setInput('code', 'USD');
  await settled(fixture);
  return { fixture, list, root: fixture.nativeElement as HTMLElement, currencies };
}

describe('CurrencyField', () => {
  it('propose la liste du serveur, et connaît les décimales de chacune', async () => {
    const { list, root } = await render();
    expect(root.querySelector('input')?.value).toContain('(USD)');
    expect(list.exponentOf('JPY')).toBe(0);
    expect(list.exponentOf('XXX')).toBeNull();
  });

  it('dit la panne et se relit', async () => {
    const { fixture, root, currencies } = await render(
      vi.fn(async () => CURRENCIES).mockRejectedValueOnce(new Error('réseau')),
    );
    root.querySelector<HTMLButtonElement>('[data-currencies-failed] button')?.click();
    await settled(fixture);
    expect(currencies).toHaveBeenCalledTimes(2);
    expect(root.querySelector('fold-combobox')).not.toBeNull();
  });
});
