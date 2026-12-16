import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { OnlineShopNotice } from './online-shop-notice';

@Component({
  imports: [OnlineShopNotice],
  template: `<app-online-shop-notice>Rien ne s’y vend.</app-online-shop-notice>`,
})
class Page {}

describe('OnlineShopNotice', () => {
  it('dit que rien n’est branché, puis ce que cela change ici', () => {
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    const said = (fixture.nativeElement as HTMLElement).textContent;
    expect(said).toMatch(/pas encore branchée\..*Rien ne s’y vend\./su);
  });
});
