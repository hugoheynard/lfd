import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it } from 'vitest';

import type { OneOffBuyerView } from '@lfd/backoffice-contracts';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { blankNewBuyer, type BuyerDraft } from '../manual-invoice-issue';
import { ManualInvoicesService } from '../manual-invoices.service';
import { ManualInvoiceBuyer } from './manual-invoice-buyer';

/**
 * Sans `b2b_companies:read`, pas de « client avec compte » ; un ponctuel se
 * cherche dans l'entité choisie ; un particulier n'a ni SIREN ni TVA.
 */

const FOUND: OneOffBuyerView = {
  id: 'ob1',
  kind: 'person',
  name: 'Jeanne Martin',
  legalForm: null,
  siren: null,
  vatNumber: null,
  addressLines: ['1 rue du Lac'],
  countryCode: 'FR',
  email: 'jeanne@martin.test',
  legalEntityId: 'le1',
  ledgerChoice: 'common',
  createdAt: '2026-12-01T09:00:00.000Z',
};

async function render(mode: BuyerDraft['mode'], canCompanies: boolean) {
  const searches: { q: string; entity: string | null }[] = [];
  let companiesRead = 0;
  TestBed.configureTestingModule({
    imports: [ManualInvoiceBuyer],
    providers: [
      {
        provide: ManualInvoicesService,
        useValue: {
          searchOneOffBuyers: (q: string, entity: string | null) => {
            searches.push({ q, entity });
            return Promise.resolve({ buyers: [FOUND] });
          },
        },
      },
      {
        provide: AdminCompaniesService,
        useValue: {
          list: () => {
            companiesRead += 1;
            return Promise.resolve([{ id: 'c1', raisonSociale: 'Le Lac SAS', enseigne: '' }]);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ManualInvoiceBuyer);
  fixture.componentRef.setInput('buyer', {
    mode,
    companyId: null,
    oneOffBuyerId: null,
    newBuyer: blankNewBuyer('business'),
  } satisfies BuyerDraft);
  fixture.componentRef.setInput('legalEntityId', 'le1');
  fixture.componentRef.setInput('canCompanies', canCompanies);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, searches, companiesRead: () => companiesRead };
}

describe('ManualInvoiceBuyer', () => {
  it('n’offre pas le client existant sans le droit de lire les comptes', async () => {
    const { fixture, companiesRead } = await render('one_off_new', false);
    const toggle = fixture.debugElement.query(By.css('fold-view-toggle'));
    const options = (
      toggle.componentInstance as { options: () => readonly { value: string }[] }
    ).options();
    expect(options.map((option) => option.value)).toEqual(['one_off_existing', 'one_off_new']);
    expect(companiesRead()).toBe(0);
  });

  it('lit les clients quand on choisit parmi eux', async () => {
    const { companiesRead } = await render('company', true);
    expect(companiesRead()).toBe(1);
  });

  it('cherche un ponctuel dans l’entité choisie, et dit son compte', async () => {
    const { fixture, searches } = await render('one_off_existing', false);
    const combo = fixture.debugElement.query(By.css('fold-combobox'));
    combo.triggerEventHandler('searchChange', 'Jea');
    await fixture.whenStable();
    combo.triggerEventHandler('valueChange', 'ob1');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(searches).toEqual([{ q: 'Jea', entity: 'le1' }]);
    expect(fixture.componentInstance.buyer().oneOffBuyerId).toBe('ob1');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-picked-ledger]')?.textContent,
    ).toContain('clients divers');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-picked-ledger]')?.textContent,
    ).toContain('Sa facture part à jeanne@martin.test');
  });

  it('saisit l’adresse e-mail, facultative, et la garde quand la sorte change', async () => {
    const { fixture } = await render('one_off_new', false);
    fixture.debugElement
      .query(By.css('[data-one-off-email]'))
      .triggerEventHandler('valueChange', 'jeanne@martin.test');
    fixture.debugElement
      .queryAll(By.css('fold-listbox'))[0]
      ?.triggerEventHandler('selectionChange', 'person');
    await fixture.whenStable();

    expect(fixture.componentInstance.buyer().newBuyer.email).toBe('jeanne@martin.test');
  });

  it('repart d’un particulier sans SIREN ni TVA, en clients divers', async () => {
    const { fixture } = await render('one_off_new', false);
    fixture.debugElement
      .queryAll(By.css('fold-listbox'))[0]
      ?.triggerEventHandler('selectionChange', 'person');
    await fixture.whenStable();
    fixture.detectChanges();
    const labels = fixture.debugElement
      .queryAll(By.css('fold-input'))
      .map((input) => (input.componentInstance as { label: () => string | undefined }).label());

    expect(labels).not.toContain('SIREN');
    expect(fixture.componentInstance.buyer().newBuyer).toMatchObject({
      kind: 'person',
      ledgerChoice: 'common',
    });
  });

  /**
   * Régression : en modifiant un brouillon de devis à acheteur ponctuel, la
   * liste « Déjà facturé, sans compte » restait muette jusqu'à une recherche.
   */
  it('affiche d’emblée le ponctuel déjà choisi, sans recherche', async () => {
    const { fixture, searches } = await render('one_off_existing', false);
    fixture.componentRef.setInput('buyer', {
      mode: 'one_off_existing',
      companyId: null,
      oneOffBuyerId: 'ob1',
      newBuyer: blankNewBuyer('business'),
    } satisfies BuyerDraft);
    fixture.componentRef.setInput('knownOneOff', {
      id: 'ob1',
      name: 'Jeanne Martin',
      kind: 'person',
    });
    await fixture.whenStable();
    fixture.detectChanges();
    const combobox = fixture.debugElement.query(By.css('fold-combobox'));
    const options = (
      combobox.componentInstance as { options: () => readonly { value: string; label: string }[] }
    ).options();
    expect(options).toEqual([{ value: 'ob1', label: 'Jeanne Martin · particulier' }]);
    expect(searches).toEqual([]);
  });
});
