import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  DeclareFolieEventRecurringEventPayload,
  FolieEventCompanyView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { company, refusal, settle, theme, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { NEW_RECURRING, NEW_SLOT, planOf, type RecurringDraft } from '../data/recurring-draft';
import { RecurringEventsService } from '../data/recurring-events.service';
import { RecurringCreatePage } from './recurring-create-page';

const COMPLETE: RecurringDraft = {
  ...NEW_RECURRING,
  title: { fr: 'Jeudis', en: '' },
  venueId: 'v_1',
  periods: [{ startsOn: '2030-01-03', endsOn: '2030-03-28' }],
  slots: [{ ...NEW_SLOT, weekdays: [4], capacity: 150 }],
};

async function render(companies: readonly FolieEventCompanyView[]) {
  const declare = vi.fn(async (_payload: DeclareFolieEventRecurringEventPayload, _key: string) => ({
    id: 'rec_new',
  }));
  const choicesOf = vi.fn(async (legalEntityId: string) => ({
    venues: [venue('v_1', legalEntityId)],
    themes: [theme('t_1', legalEntityId)],
  }));
  const cardAccountsOf = vi.fn(async (_company: string) => ({ accounts: ['compte-a'] }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: RecurringEventsService, useValue: { declare } },
      {
        provide: ProgrammeService,
        useValue: { companies: async () => companies, choicesOf, cardAccountsOf },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecurringCreatePage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    page: fixture.componentInstance,
    root,
    declare,
    choicesOf,
    cardAccountsOf,
    navigate,
  };
}

describe('RecurringCreatePage', () => {
  it('une seule société en service se choisit d’elle-même', async () => {
    const { page, choicesOf } = await render([company('le_1'), company('le_old', true)]);
    expect(page.company()).toBe('le_1');
    expect(choicesOf).toHaveBeenCalledWith('le_1');
  });

  it('rien ne part sans société ni réglage complet', async () => {
    const { page } = await render([company('le_1'), company('le_2')]);
    expect(page.company()).toBeNull();
    page.draft.set(COMPLETE);
    expect(page.canSubmit()).toBe(false);
    page.company.set('le_2');
    page.draft.set(COMPLETE);
    expect(page.canSubmit()).toBe(true);
    page.draft.set({ ...COMPLETE, slots: [NEW_SLOT] });
    expect(page.canSubmit()).toBe(false);
  });

  it('changer de société relit ses comptes, et remet le compte à choisir', async () => {
    const { fixture, page, cardAccountsOf } = await render([company('le_1'), company('le_2')]);
    page.company.set('le_1');
    await fixture.whenStable();
    page.draft.set({ ...COMPLETE, payment: { ...COMPLETE.payment, account: 'compte-a' } });
    page.company.set('le_2');
    await fixture.whenStable();
    expect(cardAccountsOf.mock.calls.map(([id]) => id)).toEqual(['le_1', 'le_2']);
    expect(page.draft().payment.account).toBe('');
  });

  it('changer de société remet le lieu et les thèmes à choisir', async () => {
    const { fixture, page } = await render([company('le_1'), company('le_2')]);
    page.company.set('le_1');
    await fixture.whenStable();
    page.draft.set({
      ...COMPLETE,
      slots: [{ ...NEW_SLOT, capacity: 150, themeIds: ['t_1'] }],
    });
    page.company.set('le_2');
    await fixture.whenStable();
    expect(page.draft()).toMatchObject({
      venueId: null,
      slots: [{ themeIds: [], capacity: 150 }],
    });
  });

  it('déclare sous une clé d’intention, et mène au calendrier', async () => {
    const { page, declare, navigate } = await render([company('le_1')]);
    page.draft.set(COMPLETE);
    await page.submit();
    expect(declare).toHaveBeenCalledExactlyOnceWith(
      { legalEntityId: 'le_1', ...planOf(COMPLETE, null) },
      expect.any(String),
    );
    expect(navigate).toHaveBeenCalledWith(['/folie-event/rendez-vous', 'rec_new']);
  });

  it('un refus reste sous les yeux, la saisie aussi', async () => {
    const { fixture, page, root, declare, navigate } = await render([company('le_1')]);
    declare.mockRejectedValueOnce(refusal('La fin précède le début.'));
    page.draft.set(COMPLETE);
    await page.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('La fin précède le début.');
    expect(page.draft()).toEqual(COMPLETE);
    expect(navigate).not.toHaveBeenCalled();
  });
});
