import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SiretCell } from './siret-cell';

@Component({
  imports: [SiretCell],
  template: `<app-siret-cell [siret]="siret()" [carried]="carried()" />`,
})
class Host {
  readonly siret = signal('');
  readonly carried = signal(false);
}

function render(siret: string, carried: boolean): HTMLElement {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.siret.set(siret);
  fixture.componentInstance.carried.set(carried);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SiretCell — le SIRET dans une table', () => {
  it('montre le SIRET', () => {
    expect(render('12345678900012', false).querySelector('[data-siret]')?.textContent?.trim()).toBe(
      '12345678900012',
    );
  });

  it('un sous-compte porté par son principal : le rond barré, pas un manque', () => {
    const page = render('', true);
    expect(page.querySelector('[data-siret-not-applicable]')).not.toBeNull();
    expect(page.querySelector('[data-siret-missing]')).toBeNull();
  });

  it('sans SIRET ni principal : un tiret', () => {
    expect(render('', false).querySelector('[data-siret-missing]')).not.toBeNull();
  });
});
