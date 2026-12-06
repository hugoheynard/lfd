import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ClientBannerBlock } from './client-banner-block';

@Component({
  imports: [ClientBannerBlock],
  template: `<app-client-banner-block title="Mes commandes" lead="Suivi" />`,
})
class PlainHost {}

@Component({
  imports: [ClientBannerBlock],
  template: `<app-client-banner-block title="Planificateur">
    <span banner-title-aside data-aside>Bêta</span>
  </app-client-banner-block>`,
})
class AsideHost {}

describe('ClientBannerBlock', () => {
  it('sans marque projetée, le titre ne contient que son texte', () => {
    const fixture = TestBed.createComponent(PlainHost);
    fixture.detectChanges();
    const title = (fixture.nativeElement as HTMLElement).querySelector('h1.title');

    expect(title?.children).toHaveLength(0);
    expect(title?.textContent).toBe('Mes commandes');
  });

  it('une marque `[banner-title-aside]` se range sur la ligne du titre', () => {
    const fixture = TestBed.createComponent(AsideHost);
    fixture.detectChanges();

    const aside = (fixture.nativeElement as HTMLElement).querySelector('h1.title [data-aside]');
    expect(aside?.textContent).toBe('Bêta');
  });
});
