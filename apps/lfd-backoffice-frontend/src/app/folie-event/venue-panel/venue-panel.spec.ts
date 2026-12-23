import { TestBed } from '@angular/core/testing';
import type {
  CorrectFolieEventVenuePayload,
  DeclareFolieEventVenuePayload,
  FolieEventCompanyView,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';
import { Router } from '@angular/router';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { company, notifyDouble, refusal, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { VenuePanel } from './venue-panel';

async function render(
  held: FolieEventVenueView | null,
  companies: readonly FolieEventCompanyView[] = [company('le_1')],
  canWrite = true,
) {
  const declareVenue = vi.fn(async (_payload: DeclareFolieEventVenuePayload, _key: string) => ({
    id: 'v_new',
  }));
  const correctVenue = vi.fn(
    async (_id: string, _payload: CorrectFolieEventVenuePayload) => undefined,
  );
  const moveVenue = vi.fn(async (_id: string, _to: string, _version: number) => undefined);
  const close = vi.fn();
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: FoldPanelRef, useValue: { close } },
      { provide: ProgrammeService, useValue: { declareVenue, correctVenue, moveVenue } },
    ],
  });
  const fixture = TestBed.createComponent(VenuePanel);
  fixture.componentRef.setInput('data', { held, companies, canWrite });
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    panel: fixture.componentInstance,
    root,
    declareVenue,
    correctVenue,
    moveVenue,
    close,
  };
}

const FILLED = {
  name: ' Cave ',
  line1: '2 rue',
  postalCode: '75002',
  city: 'Paris',
  maxAttendance: 80,
};

describe('VenuePanel', () => {
  it('une fiche neuve prend la seule société en service, et attend chaque champ requis', async () => {
    const { panel } = await render(null, [company('le_1'), company('le_old', true)]);
    expect(panel.draft().legalEntityId).toBe('le_1');
    expect(panel.canSubmit()).toBe(false);
    panel.set(FILLED);
    expect(panel.canSubmit()).toBe(true);
    panel.set({ city: '  ' });
    expect(panel.canSubmit()).toBe(false);
    panel.set({ city: 'Paris', maxAttendance: null });
    expect(panel.canSubmit()).toBe(false);
  });

  it('plusieurs sociétés : il faut en choisir une', async () => {
    const { panel } = await render(null, [company('le_1'), company('le_2')]);
    panel.set(FILLED);
    expect(panel.canSubmit()).toBe(false);
    panel.set({ legalEntityId: 'le_2' });
    expect(panel.canSubmit()).toBe(true);
  });

  it('déclare sous une clé d’intention, et ferme sur true', async () => {
    const { panel, declareVenue, close } = await render(null);
    panel.set(FILLED);
    await panel.submit();
    expect(declareVenue).toHaveBeenCalledExactlyOnceWith(
      {
        legalEntityId: 'le_1',
        name: 'Cave',
        address: {
          line1: '2 rue',
          line2: '',
          postalCode: '75002',
          city: 'Paris',
          countryCode: 'FR',
        },
        maxAttendance: 80,
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('corrige une fiche tenue sous sa version, seulement si elle a changé', async () => {
    const { panel, correctVenue } = await render(venue('v_1'));
    expect(panel.canSubmit()).toBe(false);
    panel.set({ maxAttendance: 250 });
    await panel.submit();
    expect(correctVenue).toHaveBeenCalledExactlyOnceWith('v_1', {
      version: 3,
      name: 'Lieu v_1',
      address: venue('v_1').address,
      maxAttendance: 250,
    });
  });

  it('archivé ou sans droit, rien ne s’enregistre ; il se restaure sous sa version', async () => {
    const archived = { ...venue('v_1'), status: 'archived' as const };
    const { panel, moveVenue } = await render(archived);
    panel.set({ maxAttendance: 250 });
    expect(panel.canSubmit()).toBe(false);
    await panel.move('restore');
    expect(moveVenue).toHaveBeenCalledExactlyOnceWith('v_1', 'restore', 3);
    TestBed.resetTestingModule();
    const readOnly = await render(venue('v_1'), [company('le_1')], false);
    readOnly.panel.set({ maxAttendance: 250 });
    expect(readOnly.panel.canSubmit()).toBe(false);
  });

  it('un refus reste dans le panneau, la saisie avec', async () => {
    const { fixture, panel, root, correctVenue, close } = await render(venue('v_1'));
    correctVenue.mockRejectedValueOnce(refusal('Des séances dépassent cette jauge.'));
    panel.set({ maxAttendance: 10 });
    await panel.submit();
    await fixture.whenStable();
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('dépassent cette jauge');
    expect(panel.draft().maxAttendance).toBe(10);
    expect(close).not.toHaveBeenCalled();
  });

  it('les salles du lieu ne se proposent qu’avec leur droit, et ferment le panneau', async () => {
    const { fixture, root, close } = await render(venue('v_1'));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(root.querySelector('[data-rooms]')).toBeNull();
    fixture.componentRef.setInput('data', {
      held: venue('v_1'),
      companies: [company('le_1')],
      canWrite: false,
      canReadRooms: true,
    });
    await fixture.whenStable();
    await fixture.componentInstance.showRooms('v_1');
    expect(root.querySelector('[data-rooms]')).not.toBeNull();
    expect(close).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/folie-event/lieux', 'v_1', 'salles']);
  });
});
