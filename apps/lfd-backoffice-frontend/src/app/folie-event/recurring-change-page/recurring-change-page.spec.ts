import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  ChangeFolieEventRecurringEventPayload,
  FolieEventPreviewedDateView,
  FolieEventRecurringPreviewView,
  PreviewFolieEventRecurringChangePayload,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, recurring, refusal, settle, theme, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import {
  NEW_TEMPLATE,
  planOf,
  type RecurringDraft,
  recurringDraftOf,
} from '../data/recurring-draft';
import { RecurringEventsService } from '../data/recurring-events.service';
import { RecurringChangePage } from './recurring-change-page';

function dated(id: string, version: number): FolieEventPreviewedDateView {
  return { id, number: `EV-${id}`, day: '2030-01-10', startTime: '22:00', version, reason: null };
}

const PREVIEW: FolieEventRecurringPreviewView = {
  version: 5,
  updated: [dated('a', 1)],
  setAside: [dated('b', 2)],
  kept: [dated('c', 3)],
  blocking: [],
  daysToPrepare: [],
};

async function render(preview: FolieEventRecurringPreviewView = PREVIEW) {
  const one = vi.fn(async (_id: string) => recurring());
  const previewFn = vi.fn(
    async (_id: string, _payload: PreviewFolieEventRecurringChangePayload) => preview,
  );
  const change = vi.fn(
    async (_id: string, _payload: ChangeFolieEventRecurringEventPayload) => undefined,
  );
  const choicesOf = vi.fn(async () => ({ venues: [venue('v_1')], themes: [theme('t_1')] }));
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provider,
      { provide: RecurringEventsService, useValue: { one, preview: previewFn, change } },
      {
        provide: ProgrammeService,
        useValue: { choicesOf, cardAccountsOf: async () => ({ accounts: [] }) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecurringChangePage);
  fixture.componentRef.setInput('id', 'rec_1');
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, one, previewFn, change, navigate };
}

/** Le même, avec plus de places dans son créneau. */
function roomier(capacity: number | null = 180): RecurringDraft {
  const draft = recurringDraftOf(recurring());
  return { ...draft, slots: draft.slots.map((slot) => ({ ...slot, capacity })) };
}

describe('RecurringChangePage', () => {
  it('s’ouvre sur le rendez-vous tenu : rien à prévisualiser tant que rien ne change', async () => {
    const { page, one } = await render();
    expect(one).toHaveBeenCalledWith('rec_1');
    expect(page.draft()).toEqual(recurringDraftOf(recurring()));
    expect(page.changed()).toBe(false);
    expect(page.canSave()).toBe(false);
  });

  it('l’aperçu part avec la version du rendez-vous et la saisie', async () => {
    const { page, previewFn } = await render();
    const draft = roomier();
    page.edit(draft);
    expect(page.canPreview()).toBe(true);
    await page.showPreview();
    expect(previewFn).toHaveBeenCalledExactlyOnceWith('rec_1', {
      version: 4,
      ...planOf(draft, recurring().payment),
    });
    expect(page.preview()).toEqual(PREVIEW);
    expect(page.canSave()).toBe(true);
  });

  it('toucher à la saisie efface l’aperçu : on ne valide que ce qu’on a vu', async () => {
    const { page } = await render();
    page.edit(roomier());
    await page.showPreview();
    page.edit(roomier(190));
    expect(page.preview()).toBeNull();
    expect(page.canSave()).toBe(false);
  });

  it('retirer un tarif en place prévient pour ses codes promo ; en ajouter un, non', async () => {
    const { fixture, page, root } = await render();
    const draft = recurringDraftOf(recurring());
    const warned = () => root.querySelector('[data-dropped-ticket]') !== null;
    page.edit({ ...draft, tickets: [...draft.tickets, NEW_TEMPLATE] });
    await fixture.whenStable();
    expect(warned()).toBe(false);
    page.edit({ ...draft, tickets: [NEW_TEMPLATE] });
    await fixture.whenStable();
    expect(warned()).toBe(true);
  });

  it('une saisie incomplète ne se prévisualise pas', async () => {
    const { page, previewFn } = await render();
    page.edit(roomier(null));
    expect(page.canPreview()).toBe(false);
    await page.showPreview();
    expect(previewFn).not.toHaveBeenCalled();
  });

  it('une date qui bloque empêche d’enregistrer', async () => {
    const { page } = await render({ ...PREVIEW, blocking: [dated('d', 4)] });
    page.edit(roomier());
    await page.showPreview();
    expect(page.canSave()).toBe(false);
  });

  it('enregistre sous la version de l’aperçu, avec chaque date vue et sa version', async () => {
    const { page, change, navigate } = await render();
    const draft = roomier();
    page.edit(draft);
    await page.showPreview();
    await page.save();
    expect(change).toHaveBeenCalledExactlyOnceWith('rec_1', {
      version: 5,
      dates: [
        { id: 'a', version: 1 },
        { id: 'b', version: 2 },
        { id: 'c', version: 3 },
      ],
      ...planOf(draft, recurring().payment),
    });
    expect(navigate).toHaveBeenCalledWith(['/folie-event/rendez-vous', 'rec_1']);
  });

  it('un refus efface l’aperçu, garde la saisie et se lit dans ses mots', async () => {
    const { fixture, page, root, change, navigate } = await render();
    change.mockRejectedValueOnce(refusal('Le calendrier a bougé : revoyez l’aperçu.'));
    const draft = roomier();
    page.edit(draft);
    await page.showPreview();
    await page.save();
    await fixture.whenStable();
    expect(page.preview()).toBeNull();
    expect(page.draft()).toEqual(draft);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('revoyez l’aperçu');
    expect(navigate).not.toHaveBeenCalled();
  });
});
