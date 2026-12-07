import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SiteNameCard } from './site-name-card';

function render(canManage: boolean): { host: HTMLElement; renamed: number[] } {
  const renamed: number[] = [];
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(SiteNameCard);
  fixture.componentRef.setInput('name', 'ISERA');
  fixture.componentRef.setInput('canManage', canManage);
  fixture.componentInstance.rename.subscribe(() => renamed.push(1));
  fixture.detectChanges();
  return { host: fixture.nativeElement as HTMLElement, renamed };
}

describe('SiteNameCard', () => {
  it('montre le nom du site et, avec le droit, le geste pour le renommer', () => {
    const { host, renamed } = render(true);
    expect(host.textContent).toContain('ISERA');
    const button = host.querySelector<HTMLButtonElement>('[data-rename-site]');
    expect(button?.textContent).toContain('Renommer le site');
    button?.click();
    expect(renamed).toEqual([1]);
  });

  it('sans le droit d’écriture, le nom se lit sans geste', () => {
    const { host } = render(false);
    expect(host.textContent).toContain('ISERA');
    expect(host.querySelector('[data-rename-site]')).toBeNull();
  });
});
