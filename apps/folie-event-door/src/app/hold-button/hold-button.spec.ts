import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HOLD_MS, HoldButton } from './hold-button';

let fixture: ComponentFixture<HoldButton>;
let held: number;

const button = () => (fixture.nativeElement as HTMLElement).querySelector('button');
const point = (type: string) =>
  button()?.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0 }));

beforeEach(() => {
  vi.useFakeTimers();
  held = 0;
  fixture = TestBed.createComponent(HoldButton);
  fixture.componentRef.setInput('label', 'Maintenir');
  fixture.componentRef.setInput('hint', 'Une seconde');
  fixture.componentInstance.held.subscribe(() => (held += 1));
  fixture.detectChanges();
});
afterEach(() => vi.useRealTimers());

describe('le bouton à maintenir', () => {
  it('tenu une seconde, agit une seule fois', () => {
    point('pointerdown');
    vi.advanceTimersByTime(HOLD_MS);
    point('pointerup');
    point('pointerdown');
    vi.advanceTimersByTime(HOLD_MS);
    expect(held).toBe(1);
  });

  it.each(['pointerup', 'pointerleave', 'pointercancel'])('%s avant la fin : rien', (end) => {
    point('pointerdown');
    vi.advanceTimersByTime(HOLD_MS - 1);
    point(end);
    vi.advanceTimersByTime(HOLD_MS);
    expect(held).toBe(0);
  });

  it('un toucher court ne suffit pas, même suivi de son clic', () => {
    point('pointerdown');
    point('pointerup');
    button()?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(held).toBe(0);
  });

  it('au clavier, l’activer suffit', () => {
    button()?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    expect(held).toBe(1);
  });
});
