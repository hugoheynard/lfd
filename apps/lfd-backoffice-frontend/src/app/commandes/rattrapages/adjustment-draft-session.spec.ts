import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { AdjustmentDraftView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { AdjustmentDraftSession, type AdjustmentDraftSave } from './adjustment-draft-session';

/**
 * Le brouillon d'une fenêtre de rattrapage : lu puis posé dans la saisie,
 * jamais enregistré avant la lecture ni vide, enregistré après la pause avec
 * la révision lue, rechargé sur un 409, pas retenté après un autre échec tant
 * que la saisie ne change pas, abandonné ; le bon changé se dit.
 */

/** Une saisie réduite à un texte : vide quand il est vide. */
interface Input {
  readonly text?: string;
}

const PAUSE_MS = 2;

const draftOf = (text: string, revision = 3): AdjustmentDraftView<Input> => ({
  id: 'draft_1',
  revision,
  payload: { text },
  noteChanged: false,
  updatedAt: '2026-11-30T13:32:00.000Z',
  updatedByStaffId: 'stf_1',
});

interface Setup {
  readonly read?: () => Promise<{ draft: AdjustmentDraftView<Input> | null }>;
  readonly save?: (
    request: AdjustmentDraftSave<Input>,
  ) => Promise<{ id: string; revision: number }>;
  readonly abandon?: () => Promise<void>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function open(setup: Setup = {}) {
  const text = signal('');
  const held = signal(false);
  const reads: number[] = [];
  const saves: AdjustmentDraftSave<Input>[] = [];
  const abandons: number[] = [];
  const applied: (AdjustmentDraftView<Input> | null)[] = [];
  const session = TestBed.runInInjectionContext(
    () =>
      new AdjustmentDraftSession<Input>({
        read: () => {
          reads.push(reads.length);
          return setup.read === undefined ? Promise.resolve({ draft: null }) : setup.read();
        },
        save: (request) => {
          saves.push(request);
          return setup.save === undefined
            ? Promise.resolve({ id: 'draft_9', revision: request.revision + 1 })
            : setup.save(request);
        },
        abandon: () => {
          abandons.push(abandons.length);
          return setup.abandon === undefined ? Promise.resolve() : setup.abandon();
        },
        payload: computed(() => (text() === '' ? {} : { text: text() })),
        isEmpty: (payload) => payload.text === undefined,
        apply: (draft) => {
          applied.push(draft);
          text.set(draft?.payload.text ?? '');
        },
        held,
        pauseMs: PAUSE_MS,
      }),
  );
  /** Laisse passer l'effet, la pause et l'enregistrement. */
  const flush = async (): Promise<void> => {
    for (let round = 0; round < 4; round += 1) {
      TestBed.tick();
      await wait(PAUSE_MS * 3);
    }
    TestBed.tick();
  };
  return { session, text, held, reads, saves, abandons, applied, flush };
}

describe('AdjustmentDraftSession — la lecture', () => {
  it('pose le brouillon lu dans la saisie, avec son heure, sans rien enregistrer', async () => {
    const { session, text, saves, applied, flush } = open({
      read: () => Promise.resolve({ draft: draftOf('deux croissants') }),
    });

    await session.load();
    await flush();

    expect(applied).toEqual([draftOf('deux croissants')]);
    expect(text()).toBe('deux croissants');
    expect(session.hasDraft()).toBe(true);
    expect(session.reference()).toEqual({ id: 'draft_1', revision: 3 });
    expect(session.status()).toMatch(/^Brouillon enregistré à \d\d:\d\d$/);
    expect(saves).toEqual([]);
  });

  it('avant la lecture, une saisie ne s’enregistre pas', async () => {
    const { text, saves, flush } = open();

    text.set('saisi avant la lecture');
    await flush();

    expect(saves).toEqual([]);
  });

  it('sans brouillon, ouvrir n’écrit rien, et une saisie vide ne s’enregistre jamais', async () => {
    const { session, text, saves, flush } = open();
    await session.load();

    text.set('x');
    text.set('');
    await flush();

    expect(saves).toEqual([]);
    expect(session.hasDraft()).toBe(false);
    expect(session.status()).toBe('');
  });

  it('un brouillon illisible se dit, et la saisie s’enregistre quand même ensuite', async () => {
    const { session, text, saves, flush } = open({
      read: () =>
        Promise.reject(new HttpErrorResponse({ status: 500, error: { message: 'Panne.' } })),
    });
    await session.load();
    expect(session.error()).toBe('Panne.');

    text.set('repris');
    await flush();

    expect(saves).toEqual([{ revision: 0, payload: { text: 'repris' } }]);
  });

  it('un bon changé depuis le brouillon se dit, jusqu’à l’abandon', async () => {
    const { session } = open({
      read: () => Promise.resolve({ draft: { ...draftOf('a'), noteChanged: true } }),
    });

    await session.load();
    expect(session.noteChanged()).toBe(true);

    await session.abandon();
    expect(session.noteChanged()).toBe(false);
  });
});

describe('AdjustmentDraftSession — l’enregistrement', () => {
  it('s’enregistre après la pause, avec la révision lue, puis la suivante', async () => {
    const { session, text, saves, flush } = open({
      read: () => Promise.resolve({ draft: draftOf('a') }),
    });
    await session.load();

    text.set('ab');
    TestBed.tick();
    // Pas avant la pause.
    expect(saves).toEqual([]);
    await flush();
    text.set('abc');
    await flush();

    expect(saves).toEqual([
      { revision: 3, payload: { text: 'ab' } },
      { revision: 4, payload: { text: 'abc' } },
    ]);
    expect(session.reference()).toEqual({ id: 'draft_9', revision: 5 });
    expect(session.status()).toMatch(/^Brouillon enregistré à \d\d:\d\d$/);
    expect(session.error()).toBeNull();
  });

  it('rien ne s’enregistre pendant que la proposition part', async () => {
    const { session, text, held, saves, flush } = open();
    await session.load();

    held.set(true);
    text.set('a');
    await flush();
    expect(saves).toEqual([]);

    held.set(false);
    await flush();
    expect(saves).toEqual([{ revision: 0, payload: { text: 'a' } }]);
  });

  it('un 409 recharge le brouillon du collègue, sans l’écraser, et dit pourquoi', async () => {
    const reads = [draftOf('a'), draftOf('du collègue', 5)];
    const { session, text, saves, flush } = open({
      read: () => Promise.resolve({ draft: reads.shift() ?? null }),
      save: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Un collègue a modifié ce brouillon : il est rechargé.' },
          }),
        ),
    });
    await session.load();

    text.set('le mien');
    await flush();

    expect(saves).toHaveLength(1);
    expect(text()).toBe('du collègue');
    expect(session.reference()).toEqual({ id: 'draft_1', revision: 5 });
    expect(session.error()).toBe('Un collègue a modifié ce brouillon : il est rechargé.');
  });

  it('un autre échec se dit, et n’est pas retenté tant que la saisie ne change pas', async () => {
    const { session, text, saves, reads, flush } = open({
      save: () =>
        Promise.reject(new HttpErrorResponse({ status: 500, error: { message: 'Panne.' } })),
    });
    await session.load();

    text.set('a');
    await flush();
    await flush();

    expect(saves).toHaveLength(1);
    expect(reads).toHaveLength(1);
    expect(session.error()).toBe('Panne.');

    text.set('ab');
    await flush();
    expect(saves).toHaveLength(2);
  });
});

describe('AdjustmentDraftSession — l’abandon', () => {
  it('un brouillon existant qu’on vide s’enregistre vide : rien n’est rétabli à la réouverture', async () => {
    const { session, text, saves, flush } = open({
      read: () => Promise.resolve({ draft: draftOf('deux croissants') }),
    });
    await session.load();

    text.set('');
    await flush();

    expect(saves).toEqual([{ revision: 3, payload: {} }]);
    expect(session.hasDraft()).toBe(true);
  });

  it('abandonne, vide la saisie, et n’enregistre pas la saisie vidée', async () => {
    const { session, text, saves, abandons, applied, flush } = open({
      read: () => Promise.resolve({ draft: draftOf('a') }),
    });
    await session.load();

    await session.abandon();
    await flush();

    expect(abandons).toHaveLength(1);
    expect(applied.at(-1)).toBeNull();
    expect(text()).toBe('');
    expect(session.hasDraft()).toBe(false);
    expect(session.reference()).toBeNull();
    expect(session.status()).toBe('');
    expect(saves).toEqual([]);
  });

  it('un abandon refusé se dit, et le brouillon reste', async () => {
    const { session, text } = open({
      read: () => Promise.resolve({ draft: draftOf('a') }),
      abandon: () =>
        Promise.reject(new HttpErrorResponse({ status: 500, error: { message: 'Panne.' } })),
    });
    await session.load();

    await session.abandon();

    expect(session.error()).toBe('Panne.');
    expect(session.hasDraft()).toBe(true);
    expect(text()).toBe('a');
  });
});
