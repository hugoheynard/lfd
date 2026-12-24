import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { FolieEventDayRange } from '@lfd/backoffice-contracts';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import { DayRanges } from './day-ranges';

const NOEL = { startsOn: '2030-12-19', endsOn: '2031-01-03' };

@Component({
  imports: [DayRanges],
  template: `<app-fe-day-ranges
    [(ranges)]="ranges"
    name="Période"
    addLabel="Ajouter une période"
    [required]="required()"
  />`,
})
class Host {
  readonly ranges = signal<readonly FolieEventDayRange[]>([NOEL]);
  readonly required = signal(true);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const card = fixture.debugElement.query(By.directive(DayRanges)).componentInstance as DayRanges;
  return {
    fixture,
    host: fixture.componentInstance,
    card,
    root: fixture.nativeElement as HTMLElement,
  };
}

describe('DayRanges', () => {
  it('ajoute une plage vide, la règle à son rang, et la retire', async () => {
    const { fixture, host, card, root } = await render();
    root.querySelector<HTMLButtonElement>('[data-add-range]')?.click();
    card.set(1, { startsOn: '2031-02-06' });
    await fixture.whenStable();
    expect(host.ranges()).toEqual([NOEL, { startsOn: '2031-02-06', endsOn: '' }]);
    root.querySelectorAll<HTMLButtonElement>('[data-remove-range]')[0]?.click();
    expect(host.ranges()).toEqual([{ startsOn: '2031-02-06', endsOn: '' }]);
  });

  it('la dernière période ne se retire pas ; la dernière exception, si', async () => {
    const { fixture, host, root } = await render();
    expect(root.querySelector('[data-remove-range]')).toBeNull();
    host.required.set(false);
    await fixture.whenStable();
    expect(root.querySelector('[data-remove-range]')).not.toBeNull();
  });
});
