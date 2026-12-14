import { describe, expect, it } from 'vitest';

import { isoOfLocalInput, localInputOf, windowState } from './collection-window';

const START = '2026-12-01T09:00:00.000Z';
const END = '2026-12-31T23:00:00.000Z';
const before = Date.parse(START) - 1;
const inside = Date.parse(START) + 1;
const after = Date.parse(END);

describe('windowState', () => {
  it('dit visible une fenêtre ouverte des deux côtés', () => {
    expect(windowState({ startsAt: null, endsAt: null }, inside)).toBe('live');
  });

  it('dit programmée avant le début, visible entre les bords, terminée à la fin', () => {
    const schedule = { startsAt: START, endsAt: END };
    expect(windowState(schedule, before)).toBe('scheduled');
    expect(windowState(schedule, inside)).toBe('live');
    expect(windowState(schedule, after)).toBe('ended');
  });

  it('lit un seul bord', () => {
    expect(windowState({ startsAt: null, endsAt: END }, after)).toBe('ended');
    expect(windowState({ startsAt: START, endsAt: null }, before)).toBe('scheduled');
  });
});

describe('champ datetime-local', () => {
  it('fait l’aller-retour instant → champ → instant à la minute', () => {
    const iso = '2026-12-24T17:00:00.000Z';
    expect(isoOfLocalInput(localInputOf(iso))).toBe(iso);
  });

  it('rend un bord ouvert pour un champ vide ou illisible', () => {
    expect(localInputOf(null)).toBe('');
    expect(isoOfLocalInput('  ')).toBeNull();
    expect(isoOfLocalInput('demain')).toBeNull();
  });
});
