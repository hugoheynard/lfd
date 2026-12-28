import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { notifyDouble, refusal, venue } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { VenueDanger } from './venue-danger';

async function render() {
  const moveVenue = vi.fn(async (_id: string, _to: string, _version: number) => undefined);
  const { provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [provider, { provide: ProgrammeService, useValue: { moveVenue } }],
  });
  const fixture = TestBed.createComponent(VenueDanger);
  fixture.componentRef.setInput('venue', venue('v_1'));
  const archived = vi.fn();
  fixture.componentInstance.archived.subscribe(archived);
  await fixture.whenStable();
  return { fixture, danger: fixture.componentInstance, moveVenue, archived };
}

describe('VenueDanger', () => {
  it('archive le lieu sous la version lue', async () => {
    const { danger, moveVenue, archived } = await render();
    await danger.archive();
    expect(moveVenue).toHaveBeenCalledExactlyOnceWith('v_1', 'archive', 3);
    expect(archived).toHaveBeenCalledOnce();
  });

  it('un refus se dit, et rien n’est annoncé', async () => {
    const { fixture, danger, moveVenue, archived } = await render();
    moveVenue.mockRejectedValueOnce(refusal('Rechargez la page.'));
    await danger.archive();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Rechargez la page.');
    expect(archived).not.toHaveBeenCalled();
  });
});
