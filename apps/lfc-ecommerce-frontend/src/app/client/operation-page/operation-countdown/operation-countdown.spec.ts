import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OperationCountdown, REACHED_EVERY_MS } from './operation-countdown';

const OPENING = '2026-12-26T07:00:00.000Z';

describe('OperationCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-26T06:59:58.000Z'));
  });
  afterEach(() => vi.useRealTimers());

  function mount() {
    const fixture = TestBed.createComponent(OperationCountdown);
    fixture.componentRef.setInput('until', OPENING);
    const reached = vi.fn();
    fixture.componentInstance.reached.subscribe(reached);
    fixture.detectChanges();
    return { fixture, reached, root: fixture.nativeElement as HTMLElement };
  }

  it('dit la date d’ouverture à l’heure de Paris, et cache le décompte aux lecteurs d’écran', () => {
    const { root } = mount();
    expect(root.querySelector('.opens-on')?.textContent).toContain('08:00');
    expect(root.querySelector('.cells')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('prévient à l’heure dite, puis de nouveau tant qu’il est affiché', () => {
    const { reached } = mount();
    vi.advanceTimersByTime(1000);
    expect(reached).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(reached).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(REACHED_EVERY_MS);
    expect(reached).toHaveBeenCalledTimes(2);
  });

  it('s’arrête quand il disparaît', () => {
    const { fixture, reached } = mount();
    fixture.destroy();
    vi.advanceTimersByTime(60_000);
    expect(reached).not.toHaveBeenCalled();
  });
});
