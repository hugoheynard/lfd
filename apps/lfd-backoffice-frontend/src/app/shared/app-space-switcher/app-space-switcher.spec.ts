import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppSpaceStore } from '../app-spaces/app-space.store';
import { AppSpaceSwitcher } from './app-space-switcher';

@Component({ standalone: true, template: '' })
class Blank {}

describe('AppSpaceSwitcher', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Blank }])],
    });
    TestBed.inject(AppSpaceStore).bindAccess({
      lfc: () => '/',
      finance: () => '/finance',
      analytics: () => null,
      'folie-shop': () => null,
      'folie-event': () => null,
      media: () => null,
      ops: () => null,
      admin: () => null,
    });
    await TestBed.inject(Router).navigateByUrl('/finance/chorus-pro');
  });

  function render(expanded = true) {
    const fixture = TestBed.createComponent(AppSpaceSwitcher);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    return fixture;
  }

  const trigger = (host: HTMLElement) => host.querySelector('.switcher-trigger');

  it("dit l'espace ouvert : sa tuile, et son nom menu déployé", () => {
    const host: HTMLElement = render().nativeElement;
    expect(trigger(host)?.querySelector('.space-tile')).not.toBeNull();
    expect(trigger(host)?.querySelector('.space-label')?.textContent?.trim()).toBe('Comptabilité');
    expect(host.querySelector('button')?.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('ne garde que la tuile, menu replié', () => {
    const host: HTMLElement = render(false).nativeElement;
    expect(trigger(host)?.querySelector('.space-tile')).not.toBeNull();
    expect(trigger(host)?.querySelector('.space-label')).toBeNull();
  });

  it("marque l'espace ouvert, pour l'œil et pour la lecture", () => {
    const host: HTMLElement = render().nativeElement;
    const items = [...host.querySelectorAll('fold-dropdown-item')];
    const text = (item: Element, selector: string) =>
      item.querySelector(selector)?.textContent?.trim() ?? null;
    expect(
      items.map((item) => [
        text(item, '.space-label'),
        text(item, '.space-description'),
        text(item, '.switcher-hint'),
        item.querySelector('.space-check') !== null,
      ]),
    ).toEqual([
      ['La Folie Coffee', 'Ventes, production, livraison', null, false],
      ['Comptabilité', 'Société, factures', ', espace ouvert', true],
    ]);
  });

  it("mène à l'atterrissage de l'espace choisi, et le dit", () => {
    const fixture = render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    const chosen = vi.fn();
    fixture.componentInstance.chosen.subscribe(chosen);
    const first = fixture.nativeElement.querySelector(
      'fold-dropdown-item button',
    ) as HTMLButtonElement;
    first.click();
    expect(navigate).toHaveBeenCalledWith('/');
    expect(chosen).toHaveBeenCalled();
  });
});
