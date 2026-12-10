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
    TestBed.inject(AppSpaceStore).bindAccess({ lfc: () => '/', finance: () => '/finance' });
    await TestBed.inject(Router).navigateByUrl('/finance/chorus-pro');
  });

  function render(expanded = true) {
    const fixture = TestBed.createComponent(AppSpaceSwitcher);
    fixture.componentRef.setInput('expanded', expanded);
    fixture.detectChanges();
    return fixture;
  }

  it("dit l'espace ouvert : sa pastille, et son nom menu déployé", () => {
    const host: HTMLElement = render().nativeElement;
    expect(host.querySelector('.switcher-mark')?.textContent?.trim()).toBe('FIN');
    expect(host.querySelector('.switcher-label')?.textContent?.trim()).toBe('Finance');
    expect(host.querySelector('button')?.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('ne garde que la pastille, menu replié', () => {
    const host: HTMLElement = render(false).nativeElement;
    expect(host.querySelector('.switcher-mark')).not.toBeNull();
    expect(host.querySelector('.switcher-label')).toBeNull();
  });

  it("marque l'espace ouvert, pour l'œil et pour la lecture", () => {
    const host: HTMLElement = render().nativeElement;
    const items = [...host.querySelectorAll('fold-dropdown-item')];
    expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'La Folie Coffee',
      'Finance, espace ouvert',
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
