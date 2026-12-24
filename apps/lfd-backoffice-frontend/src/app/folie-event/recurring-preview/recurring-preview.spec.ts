import { TestBed } from '@angular/core/testing';
import type { FolieEventRecurringPreviewView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { dayLabel } from '../data/labels';
import { RecurringPreview } from './recurring-preview';

const EMPTY: FolieEventRecurringPreviewView = {
  version: 1,
  updated: [],
  setAside: [],
  kept: [],
  blocking: [],
  daysToPrepare: [],
};

function render(preview: FolieEventRecurringPreviewView) {
  const fixture = TestBed.createComponent(RecurringPreview);
  fixture.componentRef.setInput('preview', preview);
  return fixture.componentInstance;
}

describe('RecurringPreview', () => {
  it('ne montre que les groupes qui ont des dates, ce qui bloque en tête', () => {
    const preview = render({
      ...EMPTY,
      kept: [
        { id: 'k', number: 'EV-2', day: null, startTime: null, version: 1, reason: 'published' },
      ],
      blocking: [
        {
          id: 'b',
          number: 'EV-1',
          day: '2030-01-10',
          startTime: '18:00',
          version: 1,
          reason: 'hand_edited',
        },
      ],
      daysToPrepare: [{ day: '2030-01-17', startTime: '18:00' }],
    });
    expect(preview.groups().map(({ key }) => key)).toEqual(['blocking', 'kept', 'toPrepare']);
    expect(preview.groups()[0]?.lines).toEqual([
      `${dayLabel('2030-01-10')}, 18:00 · EV-1 · Modifiée à la main`,
    ]);
    expect(preview.groups()[1]?.lines).toEqual(['EV-2 · Déjà publiée']);
    expect(preview.groups()[2]?.lines).toEqual([`${dayLabel('2030-01-17')}, 18:00`]);
  });

  it('rien ne change : aucun groupe', () => {
    expect(render(EMPTY).groups()).toEqual([]);
  });
});
