import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { CompanyCell } from './company-cell';

@Component({
  imports: [CompanyCell],
  template: `<app-company-cell
    [tradeName]="trade()"
    legalName="Café des Arts SAS"
    [companyId]="id()"
    ><span data-extra>Virement</span></app-company-cell
  >`,
})
class Host {
  readonly trade = signal<string | null>('Les Arts');
  readonly id = signal<string | null>('co_1');
}

function render(trade: string | null, id: string | null): HTMLElement {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.trade.set(trade);
  fixture.componentInstance.id.set(id);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (page: HTMLElement, sel: string): string | undefined =>
  page.querySelector(sel)?.textContent?.trim();

describe('CompanyCell — la société dans une table', () => {
  it('l’enseigne en gras, la raison sociale dessous, la flèche vers la fiche', () => {
    const page = render('Les Arts', 'co_1');
    expect(text(page, '[data-client-name]')).toBe('Les Arts');
    expect(text(page, '[data-client-legal]')).toBe('Café des Arts SAS');
    const sheet = page.querySelector('[data-client-sheet]');
    expect(sheet?.getAttribute('href')).toBe('/comptes-clients/co_1');
    expect(sheet?.getAttribute('aria-label')).toBe('Voir la fiche de Les Arts');
    expect(text(page, '[data-extra]')).toBe('Virement');
  });

  it('sans enseigne : la raison sociale en gras, et toujours dessous', () => {
    const page = render('  ', 'co_1');
    expect(text(page, '[data-client-name]')).toBe('Café des Arts SAS');
    expect(text(page, '[data-client-legal]')).toBe('Café des Arts SAS');
  });

  it('sans société à ouvrir, pas de flèche', () => {
    expect(render(null, null).querySelector('[data-client-sheet]')).toBeNull();
  });
});
