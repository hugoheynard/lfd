import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PosterColorField } from './poster-color-field';

function setup(color: string | null, inherited: string | null = null, readOnly = false) {
  TestBed.configureTestingModule({ imports: [PosterColorField] });
  const fixture = TestBed.createComponent(PosterColorField);
  fixture.componentRef.setInput('color', color);
  fixture.componentRef.setInput('inherited', inherited);
  fixture.componentRef.setInput('readOnly', readOnly);
  const emitted: (string | null)[] = [];
  fixture.componentInstance.colorChange.subscribe((next) => emitted.push(next));
  fixture.detectChanges();
  const host: HTMLElement = fixture.nativeElement;
  return { host, emitted };
}

describe('la couleur de l’affiche', () => {
  it('vide, montre celle du thème et dit d’où elle vient', () => {
    const { host } = setup(null, '#ffc72e');
    expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Aperçu #ffc72e');
    expect(host.querySelector('[data-source]')?.textContent).toContain('thème');
    expect(host.querySelector('[data-clear]')).toBeNull();
  });

  it('se choisit, puis se retire pour revenir au thème', () => {
    const { host, emitted } = setup('#2350ff', '#ffc72e');
    const picker = host.querySelector<HTMLInputElement>('[data-picker]');
    if (picker !== null) {
      picker.value = '#ff0000';
      picker.dispatchEvent(new Event('input'));
    }
    host.querySelector<HTMLButtonElement>('[data-clear]')?.click();
    expect(emitted).toEqual(['#ff0000', null]);
    expect(host.querySelector('[data-source]')).toBeNull();
  });

  it('en lecture seule, ne propose aucun geste', () => {
    const { host } = setup('#2350ff', null, true);
    expect(host.querySelector('[data-picker], [data-clear]')).toBeNull();
  });
});
