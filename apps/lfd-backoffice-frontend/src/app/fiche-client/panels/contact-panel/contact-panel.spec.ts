import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ContactFields, type CompanyContactDraft } from '@lfd/b2b-ui/company';
import { FoldPanelRef } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../../notify.service';
import {
  AdminContactPanel,
  type AdminContactPanelData,
  CHANGE_HOLDER_EMAIL,
} from './contact-panel';

const INITIAL: CompanyContactDraft = {
  firstName: 'Karim',
  lastName: 'Rousseau',
  fonction: '',
  email: 'karim@comptoir.fr',
  phone: '',
  role: '',
};

const HOLDER: AdminContactPanelData = {
  companyId: 'cmp_1',
  revision: 7,
  target: { kind: 'primary' },
  initial: INITIAL,
};

const CONTACT: AdminContactPanelData = {
  companyId: 'cmp_1',
  revision: 7,
  target: { kind: 'additional', contactId: 'ct_1' },
  initial: { ...INITIAL, email: 'compta@comptoir.fr', role: 'billing' },
};

/** Ce qui est parti vers le serveur : la charge du détenteur. */
class RecordingCompanies {
  holders: unknown[] = [];
  updatePrimaryContact(_id: string, payload: unknown): Promise<void> {
    this.holders.push(payload);
    return Promise.resolve();
  }
}

class RecordingRef {
  closes: unknown[] = [];
  close(result?: unknown): void {
    this.closes.push(result);
  }
}

function boot(data: AdminContactPanelData) {
  const companies = new RecordingCompanies();
  const ref = new RecordingRef();
  TestBed.configureTestingModule({
    providers: [
      { provide: AdminCompaniesService, useValue: companies },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      { provide: FoldPanelRef, useValue: ref },
    ],
  });
  const fixture = TestBed.createComponent(AdminContactPanel);
  fixture.componentRef.setInput('data', data);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const fields = (): ContactFields =>
    fixture.debugElement.query(By.directive(ContactFields)).componentInstance as ContactFields;
  const emailInput = (): HTMLInputElement | null => el.querySelector('input[type="email"]');
  const changeButton = (): HTMLButtonElement | undefined =>
    [...el.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === "Changer l'adresse du détenteur",
    );
  return { fixture, companies, ref, fields, emailInput, changeButton };
}

describe("panneau Contact — l'e-mail du détenteur", () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('se lit sans se modifier, les autres champs restant éditables', () => {
    const { fields, emailInput } = boot(HOLDER);

    expect(fields().emailReadOnly()).toBe(true);
    expect(fields().readOnly()).toBe(false);
    expect(emailInput()?.readOnly).toBe(true);
  });

  it('propose « Changer l’adresse du détenteur », qui ferme en demandant le transfert', () => {
    const { ref, changeButton, companies } = boot(HOLDER);

    changeButton()?.click();

    expect(ref.closes).toEqual([CHANGE_HOLDER_EMAIL]);
    expect(companies.holders).toEqual([]);
  });

  it('enregistrer envoie l’adresse INCHANGÉE avec le reste', async () => {
    const { fixture, companies, fields } = boot(HOLDER);
    fields().value.update((draft) => ({ ...draft, phone: ' 06 00 00 00 00 ' }));
    fixture.detectChanges();

    await fixture.componentInstance['submit']();

    expect(companies.holders).toEqual([
      {
        firstName: 'Karim',
        lastName: 'Rousseau',
        fonction: '',
        email: 'karim@comptoir.fr',
        phone: '06 00 00 00 00',
        role: '',
      },
    ]);
  });

  it('un contact du carnet garde son e-mail éditable, sans le geste du détenteur', () => {
    const { fields, emailInput, changeButton } = boot(CONTACT);

    expect(fields().emailReadOnly()).toBe(false);
    expect(emailInput()?.readOnly).toBe(false);
    expect(changeButton()).toBeUndefined();
  });
});
