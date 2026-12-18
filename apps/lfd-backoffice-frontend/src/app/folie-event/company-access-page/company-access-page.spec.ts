import { TestBed } from '@angular/core/testing';
import type { FolieEventCompanyAccessView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { company, notifyDouble, permissions, refusal, settle } from '../__tests__/fixtures';
import { ProgrammeService } from '../data/programme.service';
import { CompanyAccessPage } from './company-access-page';

const MANAGER = { staffUserId: 'u_1', name: 'Alice', holdsProgramme: true, companyIds: ['le_1'] };
const ACCESS: FolieEventCompanyAccessView = {
  companies: [company('le_1'), company('le_2')],
  managers: [MANAGER],
};

async function render() {
  const companyAccess = vi.fn(async () => ACCESS);
  const grantCompany = vi.fn(async (_staff: string, _company: string) => undefined);
  const revokeCompany = vi.fn(async (_staff: string, _company: string) => undefined);
  const { notify, provider } = notifyDouble();
  TestBed.configureTestingModule({
    providers: [
      provider,
      permissions('folie_event_settings:read', 'folie_event_settings:write'),
      { provide: ProgrammeService, useValue: { companyAccess, grantCompany, revokeCompany } },
    ],
  });
  const fixture = TestBed.createComponent(CompanyAccessPage);
  await fixture.whenStable();
  await settle();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    page: fixture.componentInstance,
    root,
    companyAccess,
    grantCompany,
    revokeCompany,
    notify,
  };
}

describe('CompanyAccessPage', () => {
  it('cocher ouvre la société, puis relit ce que le serveur tient', async () => {
    const { page, grantCompany, revokeCompany, companyAccess } = await render();
    companyAccess.mockClear();
    await page.toggle(MANAGER, company('le_2'), true);
    expect(grantCompany).toHaveBeenCalledExactlyOnceWith('u_1', 'le_2');
    expect(revokeCompany).not.toHaveBeenCalled();
    expect(companyAccess).toHaveBeenCalledOnce();
  });

  it('décocher la retire', async () => {
    const { page, revokeCompany } = await render();
    await page.toggle(MANAGER, company('le_1'), false);
    expect(revokeCompany).toHaveBeenCalledExactlyOnceWith('u_1', 'le_1');
  });

  it('un refus se dit, et la case revient à ce que le serveur tient', async () => {
    const { page, grantCompany, companyAccess, notify } = await render();
    const error = refusal('Cette personne n’a pas le droit au programme.');
    grantCompany.mockRejectedValueOnce(error);
    companyAccess.mockClear();
    await page.toggle(MANAGER, company('le_2'), true);
    expect(notify.refused).toHaveBeenCalledWith(error, 'L’accès n’a pas pu être changé.');
    expect(companyAccess).toHaveBeenCalledOnce();
  });

  it('un seul changement à la fois', async () => {
    const { page, grantCompany } = await render();
    await Promise.all([
      page.toggle(MANAGER, company('le_2'), true),
      page.toggle(MANAGER, company('le_2'), true),
    ]);
    expect(grantCompany).toHaveBeenCalledOnce();
  });
});
