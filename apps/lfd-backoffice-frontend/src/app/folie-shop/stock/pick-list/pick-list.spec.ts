import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PickList } from './pick-list';

async function render() {
  const fixture = TestBed.createComponent(PickList);
  fixture.componentRef.setInput('label', 'Articles');
  fixture.componentRef.setInput('options', [{ value: 'FS-A', label: 'FS-A' }]);
  fixture.componentRef.setInput('withReference', true);
  await fixture.whenStable();
  return { fixture, list: fixture.componentInstance, root: fixture.nativeElement as HTMLElement };
}

describe('PickList', () => {
  it('ajoute un choix une seule fois, et le retire', async () => {
    const { fixture, list, root } = await render();
    list.add('FS-A');
    list.add('FS-A');
    expect(list.picked()).toEqual(['FS-A']);
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[data-chosen] button')?.click();
    expect(list.picked()).toEqual([]);
  });

  it('prend une référence que le stock ignore, pas un code-barres', async () => {
    const { fixture, list, root } = await render();
    list.reference.set('fs-z-01');
    list.addReference();
    expect(list.picked()).toEqual(['FS-Z-01']);
    list.reference.set('3760123456789');
    list.addReference();
    await fixture.whenStable();
    expect(list.picked()).toEqual(['FS-Z-01']);
    expect(root.textContent).toContain('commence par FS-');
  });
});
