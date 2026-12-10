import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DeclareLegalEntityPayload, LegalEntityView } from '@lfd/contracts';

import { LegalEntitiesService } from '../../legal-entities.service';
import { AccountBankExportsService } from '../../account-bank-exports.service';
import { MandateBankExportsService } from '../../mandate-bank-exports.service';
import { LegalEntityCollectionPage } from './legal-entity-collection-page';
import { MandatePanel, type MandatePanelData } from '../detail/mandate-panel/mandate-panel';

/**
 * Ce que ces cas tiennent, et que ni `tsc` ni le build AOT ne peuvent dire :
 *
 * - **la fiche LFC se charge par la vue composée du commerce** et renvoie à la
 *   fiche Finance de la société ;
 * - 🔴 **les DEUX boutons du mandat sont inactifs tant que l'entité ne peut pas
 *   encaisser** — le serveur répond 409 ;
 * - 🔴 **« Voir » ouvre le panneau AVEC les octets reçus**, et « Télécharger »
 *   ne l'ouvre pas ; seul « Voir » demande la variante `inline` ;
 * - **le refus du serveur s'affiche tel quel**, et le renvoi vers la procédure
 *   porte les deux nombres du serveur.
 */

function entity(over: Partial<LegalEntityView> = {}): LegalEntityView {
  return {
    id: 'le1',
    name: 'La Folie Douce',
    legalForm: 'SAS',
    siren: '552100554',
    vatNumber: 'FR89552100554',
    rcs: 'Chambéry B 552 100 554',
    shareCapitalCents: 1_000_000,
    addressLine1: '12 rue du Fournil',
    addressLine2: '',
    postalCode: '73000',
    city: 'Chambéry',
    countryCode: 'FR',
    ics: '',
    creditorBic: '',
    creditorAccountHolder: '',
    creditorAccountLine1: '',
    creditorAccountLine2: '',
    creditorAccountPostalCode: '',
    creditorAccountCity: '',
    creditorAccountCountryCode: '',
    creditorIdentityFrozen: false,
    pendingCreditorAccount: null,
    creditorAccountLast4: '',
    preNotificationDays: 14,
    autoCollectionEnabled: false,
    autoCollectionDelayHours: 1,
    billingModes: [],
    lastClosure: '2026-09-30T22:00:00.000Z',
    lastClosurePeriod: {
      closesAt: '2026-09-30T22:00:00.000Z',
      startsAt: '2026-08-31T22:00:00.000Z',
      label: 'du 1er au 30 septembre 2026',
    },
    collectionDaysAfterClosure: null,
    depositCutoff: null,
    bankCollectionLimits: {
      CORE: { perDebitCents: null, perRemittanceCents: null, monthlyCents: null },
      B2B: { perDebitCents: null, perRemittanceCents: null, monthlyCents: null },
    },
    nextCollection: {
      closesAt: '2026-10-31T23:00:00.000Z',
      plannedConstitutionAt: '2026-11-01T00:00:00.000Z',
      collectionDay: '2026-11-16',
      depositDeadline: null,
      tightDepositMargin: null,
    },
    mandateContractDescription: '',
    mandatePaymentType: 'recurrent',
    mandateScheme: 'B2B',
    archivedAt: null,
    canCollect: false,
    hasLogo: false,
    lastAutopilotRun: null,
    // FAUX par défaut : la plupart des cas ne parlent pas d'archivage, et une
    // entité « dernière en service » y désarmerait le bouton sans raison. Le
    // cas qui en parle le pose explicitement.
    isLastActive: false,
    payersWithoutModeCount: 0,
    missingToCollect: ["l'identifiant créancier (ICS)", "le compte bancaire de l'entité"],
    invoicePaymentTerms: {
      latePenaltyRateBasisPoints: null,
      recoveryIndemnityCents: null,
      earlyPaymentDiscount: null,
    },
    missingToInvoice: [],
    invoicePrefix: 'LFD',
    invoicePrefixFrozen: false,
    transferDueDaysAfterIssue: 15,
    ...over,
  };
}

const COMPLETE: Partial<LegalEntityView> = {
  ics: 'FR72ZZZ123456',
  creditorAccountLast4: '2606',
  canCollect: true,
  missingToCollect: [],
};

/** Le message de `CollectionBeforeNoticeError`, recopié : l'écran le montre TEL QUEL. */
const COLLECTION_REFUSAL =
  "L'échéance à la clôture + 4 jours tomberait avant la fin du délai de pré-notification de 14 jours.";

class FakeLegalEntities {
  row: LegalEntityView = entity();
  /** Les options reçues par chaque appel au mandat, dans l'ordre. */
  readonly mandateCalls: { readonly inline?: boolean }[] = [];

  one(): Promise<LegalEntityView> {
    return Promise.resolve(this.row);
  }

  /** Le refus du serveur, tel qu'il arrive — le 409 de l'agrégat. */
  setCollectionSchedule(): Promise<void> {
    return Promise.reject(
      new HttpErrorResponse({ status: 409, error: { message: COLLECTION_REFUSAL } }),
    );
  }

  sampleMandate(_id: string, options: { readonly inline?: boolean } = {}): Promise<Blob> {
    this.mandateCalls.push(options);
    return Promise.resolve(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
  }
}

/**
 * Double de l'hôte de panneaux : il ENREGISTRE l'ouverture au lieu de la jouer.
 *
 * Substitué plutôt qu'espionné parce que `open()` est surchargée — un espion en
 * prend la dernière signature, celle SANS `data`, et c'est précisément `data`
 * qu'on veut lire. Le remplacer évite aussi de laisser un panneau ouvert dans
 * un service `providedIn: 'root'` d'un cas à l'autre.
 */
class FakePanels {
  readonly opened: { readonly component: unknown; readonly data: MandatePanelData | undefined }[] =
    [];
  /** Ce que le panneau rend en se fermant — `undefined` = fermé sans confirmer. */
  result: DeclareLegalEntityPayload | undefined = undefined;

  open(component: unknown, config: { readonly data?: MandatePanelData } = {}): FoldPanelRef {
    this.opened.push({ component, data: config.data });
    const ref = new FoldPanelRef<DeclareLegalEntityPayload | undefined>(1, () => undefined);
    ref.close(this.result);
    return ref;
  }
}

async function render(
  api: FakeLegalEntities,
  panels: FakePanels = new FakePanels(),
  bank: { readonly accounts: number; readonly mandates: number } = { accounts: 0, mandates: 0 },
): Promise<ComponentFixture<LegalEntityCollectionPage>> {
  TestBed.configureTestingModule({
    imports: [LegalEntityCollectionPage],
    // `fold-back-link` porte un `routerLink` : sans routeur, son injection de
    // `ActivatedRoute` fait échouer la page entière.
    providers: [
      { provide: LegalEntitiesService, useValue: api },
      { provide: FoldPanelHostService, useValue: panels },
      // Le renvoi « Comptes et mandats à la banque » ne lit que ces deux
      // nombres : le stub ne rend rien d'autre.
      {
        provide: AccountBankExportsService,
        useValue: { of: () => Promise.resolve({ toExport: Array(bank.accounts).fill({}) }) },
      },
      {
        provide: MandateBankExportsService,
        useValue: { of: () => Promise.resolve({ toExportCount: bank.mandates }) },
      },
      provideRouter([]),
    ],
  });
  const fixture: ComponentFixture<LegalEntityCollectionPage> =
    TestBed.createComponent(LegalEntityCollectionPage);
  fixture.componentRef.setInput('id', 'le1');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<LegalEntityCollectionPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

/**
 * Les deux boutons du mandat, NOMMÉS — et l'ordre du gabarit vérifié au passage
 * : « Voir » d'abord, parce que c'est le geste courant.
 */
const mandateButtons = (
  fixture: ComponentFixture<LegalEntityCollectionPage>,
): { readonly view: HTMLButtonElement; readonly download: HTMLButtonElement } => {
  const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
    'app-sample-mandate-actions button',
  );
  const [view, download] = [...buttons];
  if (view === undefined || download === undefined || buttons.length !== 2) {
    throw new Error(`La page porte ${buttons.length} bouton(s) de mandat au lieu de deux.`);
  }
  return { view, download };
};

describe('LegalEntityCollectionPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ne porte plus les réglages de la société : mentions, préfixe, logo', async () => {
    const fixture = await render(new FakeLegalEntities());
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('app-invoice-terms-card')).toBeNull();
    expect(host.querySelector('app-invoice-prefix-card')).toBeNull();
    expect(host.querySelector('app-legal-entity-logo-card')).toBeNull();
    expect(host.querySelector('app-transfer-due-card')).not.toBeNull();
  });

  it('renvoie à la fiche Finance de la société', async () => {
    const fixture = await render(new FakeLegalEntities());
    const back = (fixture.nativeElement as HTMLElement).querySelector('fold-back-link a');

    expect(text(fixture)).toContain('Prélèvement — La Folie Douce');
    expect(back?.getAttribute('href')).toBe('/finance/entites-juridiques/le1');
  });

  it('refuse les DEUX gestes du mandat tant que l’entité ne peut pas encaisser', async () => {
    const fixture = await render(new FakeLegalEntities());

    const buttons = mandateButtons(fixture);
    expect([buttons.view.disabled, buttons.download.disabled]).toEqual([true, true]);
    expect(text(fixture)).toContain('Incomplète');
  });

  it('ouvre les deux gestes dès que l’entité peut encaisser', async () => {
    const api = new FakeLegalEntities();
    api.row = entity(COMPLETE);

    const fixture = await render(api);

    const buttons = mandateButtons(fixture);
    expect([buttons.view.disabled, buttons.download.disabled]).toEqual([false, false]);
    expect(buttons.view.textContent).toContain('Voir le mandat SEPA');
    expect(text(fixture)).toContain('Peut encaisser');
  });

  it('« Voir » ouvre le panneau du mandat avec le document reçu', async () => {
    const api = new FakeLegalEntities();
    api.row = entity(COMPLETE);
    const panels = new FakePanels();
    const fixture = await render(api, panels);

    mandateButtons(fixture).view.click();
    await fixture.whenStable();

    expect(panels.opened).toHaveLength(1);
    expect(panels.opened[0]?.component).toBe(MandatePanel);
    expect(panels.opened[0]?.data ?? {}).toMatchObject({
      entityName: 'La Folie Douce',
      fileName: 'mandat-sepa-exemple.pdf',
    });
    // Les octets passés au panneau sont CEUX que le serveur vient de rendre :
    // le panneau ne refait aucune requête, et fabrique son URL d'objet dessus.
    expect(panels.opened[0]?.data?.blob).toBeInstanceOf(Blob);
  });

  it('« Télécharger » n’ouvre aucun panneau, et seul « Voir » demande la variante inline', async () => {
    const api = new FakeLegalEntities();
    api.row = entity(COMPLETE);
    const panels = new FakePanels();
    const fixture = await render(api, panels);
    const buttons = mandateButtons(fixture);

    buttons.view.click();
    await fixture.whenStable();
    buttons.download.click();
    await fixture.whenStable();

    expect(api.mandateCalls).toEqual([{ inline: true }, { inline: false }]);
    expect(panels.opened).toHaveLength(1);
  });

  it('affiche tel quel le refus du serveur sur le calendrier de prélèvement', async () => {
    const fixture = await render(new FakeLegalEntities());
    const save = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        'app-collection-settings-card button',
      ),
    ].find((button) => (button.textContent ?? '').trim() === 'Enregistrer');

    save?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(text(fixture)).toContain(COLLECTION_REFUSAL);
  });

  describe('le renvoi vers la procédure de prélèvement', () => {
    it("n'affiche plus les cartes d'export : elles vivent dans la procédure", async () => {
      const fixture = await render(new FakeLegalEntities());
      const host = fixture.nativeElement as HTMLElement;

      expect(host.querySelector('app-account-bank-export-card')).toBeNull();
      expect(host.querySelector('app-mandate-bank-export-card')).toBeNull();
    });

    it('dit « à jour » sans lien quand rien ne reste à exporter', async () => {
      const fixture = await render(new FakeLegalEntities());

      expect(text(fixture)).toContain('Comptes et mandats à la banque\u00a0: à jour.');
      expect(text(fixture)).not.toContain('Ouvrir la procédure');
    });

    it('nomme les deux nombres du serveur et renvoie vers la procédure de l’entité', async () => {
      const fixture = await render(new FakeLegalEntities(), new FakePanels(), {
        accounts: 2,
        mandates: 3,
      });
      const link = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a'),
      ].find((anchor) => (anchor.textContent ?? '').includes('Ouvrir la procédure'));

      expect(text(fixture)).toContain('2 compte(s) et');
      expect(text(fixture)).toContain('3 mandat(s) à exporter');
      expect(link?.getAttribute('href')).toBe(
        '/comptabilite/procedure-de-prelevement/entite/le1?onglet=comptes',
      );
    });

    it('sans compte à exporter, renvoie à l’onglet Mandats', async () => {
      const fixture = await render(new FakeLegalEntities(), new FakePanels(), {
        accounts: 0,
        mandates: 3,
      });
      const link = (fixture.nativeElement as HTMLElement).querySelector('[data-bank-pending-link]');

      expect(link?.getAttribute('href')).toBe(
        '/comptabilite/procedure-de-prelevement/entite/le1?onglet=mandats',
      );
    });
  });
});
