import { FoldInputComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  CorrectLegalEntityPayload,
  DeclareLegalEntityPayload,
  LegalEntityView,
} from '@lfd/contracts';

import { LegalEntitiesService } from '../../legal-entities.service';
import { AccountBankExportsService } from '../../account-bank-exports.service';
import { MandateBankExportsService } from '../../mandate-bank-exports.service';
import { LegalEntityDetailPage } from './legal-entity-detail-page';
import { MandatePanel, type MandatePanelData } from './mandate-panel/mandate-panel';

/**
 * Ce que ces cas tiennent, et que ni `tsc` ni le build AOT ne peuvent dire :
 *
 * - 🔴 **les DEUX boutons du mandat sont inactifs tant que l'entité ne peut pas
 *   encaisser.** Le serveur répond 409, et un bouton actif dont la seule issue
 *   est une erreur est une affordance qui ment ;
 * - 🔴 **« Voir » ouvre le panneau AVEC les octets reçus**, et « Télécharger »
 *   ne l'ouvre pas. C'est ce qui distingue les deux gestes depuis que le
 *   document se regarde dans la page, et rien dans les types ne le dirait ;
 * - **« Voir » demande encore la variante `inline`** au serveur : c'est la
 *   seule chose qui distingue les deux requêtes côté back ;
 * - **le champ ICS disparaît une fois l'ICS posé**, pour la même raison ;
 * - 🔴 **aucun IBAN ne s'affiche.** Le champ est vide même compte enregistré :
 *   l'IBAN ne revient d'aucune route ;
 * - 🔴 **l'archivage est INACTIF quand l'entité est la dernière en service.**
 *   Le serveur répond 409 ; seul un rendu peut dire que le gabarit branche bien
 *   `isLastActive` sur le `disabled`, et qu'il nomme la sortie.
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
  /** Les déclarations reçues — la sortie offerte quand l'archivage est fermé. */
  readonly declared: DeclareLegalEntityPayload[] = [];

  one(): Promise<LegalEntityView> {
    return Promise.resolve(this.row);
  }

  /** Les corrections d'identité reçues, dans l'ordre. */
  readonly corrected: CorrectLegalEntityPayload[] = [];

  correct(_id: string, payload: CorrectLegalEntityPayload): Promise<void> {
    this.corrected.push(payload);
    return Promise.resolve();
  }

  declare(payload: DeclareLegalEntityPayload): Promise<LegalEntityView> {
    this.declared.push(payload);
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

/** Le bouton d'archivage, nommé — il vit dans la zone de danger de la fiche. */
const archiveButton = (
  fixture: ComponentFixture<LegalEntityDetailPage>,
): HTMLButtonElement | null => {
  const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
    'fold-danger-zone button',
  );
  return (
    [...buttons].find((button) => (button.textContent ?? '').includes("Archiver l'entité")) ?? null
  );
};

async function render(
  api: FakeLegalEntities,
  panels: FakePanels = new FakePanels(),
  bank: { readonly accounts: number; readonly mandates: number } = { accounts: 0, mandates: 0 },
): Promise<ComponentFixture<LegalEntityDetailPage>> {
  TestBed.configureTestingModule({
    imports: [LegalEntityDetailPage],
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
  const fixture: ComponentFixture<LegalEntityDetailPage> =
    TestBed.createComponent(LegalEntityDetailPage);
  fixture.componentRef.setInput('id', 'le1');
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const text = (fixture: ComponentFixture<LegalEntityDetailPage>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

/**
 * Les deux boutons du mandat, NOMMÉS — et l'ordre du gabarit vérifié au passage
 * : « Voir » d'abord, parce que c'est le geste courant.
 */
const mandateButtons = (
  fixture: ComponentFixture<LegalEntityDetailPage>,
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

describe('LegalEntityDetailPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enregistre le numéro de TVA en renvoyant le reste de l’identité tel quel', async () => {
    const api = new FakeLegalEntities();
    const fixture = await render(api);
    const page = fixture.nativeElement as HTMLElement;
    const field = fixture.debugElement
      .queryAll(By.directive(FoldInputComponent))
      .find(
        (one) => one.nativeElement.getAttribute('label') === 'Numéro de TVA intracommunautaire',
      );
    if (field === undefined) {
      throw new Error('Le champ du numéro de TVA est introuvable.');
    }

    (field.componentInstance as FoldInputComponent).value.set(' fr12345678901 ');
    fixture.detectChanges();
    const save = [...page.querySelectorAll<HTMLButtonElement>('button')].find((one) =>
      (one.textContent ?? '').includes('Enregistrer la TVA'),
    );
    save?.click();
    await fixture.whenStable();

    expect(api.corrected).toHaveLength(1);
    expect(api.corrected[0]).toMatchObject({
      name: api.row.name,
      vatNumber: 'fr12345678901',
      address: { line1: api.row.addressLine1, city: api.row.city },
    });
  });

  it('refuse les DEUX gestes du mandat tant que l’entité ne peut pas encaisser', async () => {
    const fixture = await render(new FakeLegalEntities());

    const buttons = mandateButtons(fixture);
    expect([buttons.view.disabled, buttons.download.disabled]).toEqual([true, true]);
    expect(text(fixture)).toContain('Incomplète');
    expect(text(fixture)).toContain("l'identifiant créancier (ICS)");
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

  it('l’état ne se lit qu’une fois : le badge est dans l’en-tête, pas dans la section', async () => {
    const api = new FakeLegalEntities();
    api.row = entity(COMPLETE);

    const fixture = await render(api);
    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('fold-badge');

    // Répéter l'état à trois centimètres ferait lire deux états là où il n'y
    // en a qu'un.
    expect(badges).toHaveLength(1);
    expect(badges[0]?.hasAttribute('titleBadge')).toBe(true);
  });

  it("n'offre PLUS de champ ICS une fois l'ICS posé", async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ics: 'FR72ZZZ123456' });

    const fixture = await render(api);
    const inputs = (fixture.nativeElement as HTMLElement).querySelectorAll('fold-input');

    expect(text(fixture)).toContain('FR72ZZZ123456');
    // Les seuls champs restants sont ceux du COMPTE — la recopie du RIB. Un
    // champ ICS ouvert promettrait un geste que le serveur refuse en 409.
    expect([...inputs].map((field) => field.getAttribute('label'))).toEqual([
      'Numéro de TVA intracommunautaire',
      'Titulaire du compte',
      'Adresse',
      'Complément',
      'Code postal',
      'Ville',
      'Pays',
      'IBAN',
      'BIC',
      // ⚠️ La carte des réglages de mandat en ajoute un depuis le 2026-09-12 :
      // le commentaire au-dessus disait « les seuls champs restants sont ceux
      // du COMPTE », et ce n'est plus vrai. Ce que ce test tient reste le même —
      // aucun champ ICS une fois l'ICS posé.
      'Description du contrat',
      // L'heure limite de dépôt (carte du prélèvement automatique, 2026-10-08)
      // n'est plus un `fold-input` depuis le 2026-10-24 : c'est un contrôle
      // d'heure (`fold-time`), et ce n'est pas un champ ICS.
      // Et la carte des mentions de la facture quatre depuis le 2026-10-08
      // (facture-emise.md) — aucun n'est un champ ICS.
      'Taux BCE de référence (%)',
      'Taux des pénalités de retard (%)',
      'Indemnité forfaitaire de recouvrement (€)',
      'Escompte pour paiement anticipé',
      // Et la carte de la numérotation un depuis le 2026-10-22 (lot ZA) : le
      // préfixe libre de l'entité fixture — toujours pas un champ ICS.
      'Préfixe des factures',
    ]);
    expect(text(fixture)).toContain('Il ne se remplace pas');
  });

  /**
   * Régression : l'IBAN se saisissait seul. Un compte sans BIC ne se découvre
   * qu'au rejet du lot, cinq jours après l'envoi — l'écran refuse donc tant que
   * les deux ne sont pas là (fix 2026-09-12).
   *
   * ⚠️ Le test porte sur l'état AU REPOS, pas sur une frappe : `fold-input`
   * n'émet pas sur un `CustomEvent` dispatché à la main, et le piloter
   * autrement demanderait de tricher avec le composant. La garde qui compte est
   * de toute façon celle du serveur — `bic` est exigé par le schéma Zod.
   */
  it('n’enregistre pas un compte tant que la recopie du RIB est incomplète', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ics: 'FR72ZZZ123456' });

    const fixture = await render(api);
    const host = fixture.nativeElement as HTMLElement;
    const save = [...host.querySelectorAll('button')].find((button) =>
      (button.textContent ?? '').includes('Enregistrer'),
    );

    expect(save?.hasAttribute('disabled')).toBe(true);
    expect(text(fixture)).toContain('Le RIB se recopie');
  });

  /** Le callout demandé : ces champs partent sur un papier que des clients signent. */
  it('annonce que ces informations partent sur les mandats SEPA', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ics: 'FR72ZZZ123456' });

    const fixture = await render(api);

    expect(text(fixture)).toContain("s'impriment sur les mandats SEPA");
    // Et il dit POURQUOI le doublon avec l'identité légale est voulu.
    expect(text(fixture)).toContain('du registre');
  });

  /**
   * Régression : le créancier imprimé gèle au premier mandat, comme l'ICS — un
   * papier signé nomme le créancier, et le débiteur a autorisé CE nom-là.
   * L'écran refuse AVANT la saisie : un formulaire qui accepte puis rend un 409
   * fait retaper pour rien (fix 2026-09-12).
   */
  it('gèle le titulaire et l’adresse dès le premier mandat, mais PAS l’IBAN', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({
      ics: 'FR72ZZZ123456',
      creditorAccountHolder: 'Crazeativity',
      creditorIdentityFrozen: true,
    });

    const fixture = await render(api);
    const host = fixture.nativeElement as HTMLElement;
    // ⚠️ On interroge les `input` NATIFS : `[disabled]` est une entrée de
    // composant, elle ne se reflète pas en attribut sur `<fold-input>`.
    const byPlaceholder = (placeholder: string): boolean =>
      host.querySelector<HTMLInputElement>(`input[placeholder^="${placeholder}"]`)?.disabled ??
      false;

    expect(text(fixture)).toContain('créancier imprimé est gelé');
    expect(byPlaceholder('Crazeativity')).toBe(true);
    expect(byPlaceholder('Route de la Balme')).toBe(true);
    expect(byPlaceholder('73150')).toBe(true);
    // 🔴 Le cas qui distingue cette règle de celle de l'ICS : on change de banque.
    expect(byPlaceholder('FR14')).toBe(false);
    expect(byPlaceholder('CEPAFRPP751')).toBe(false);
  });

  it('ne montre jamais un IBAN, seulement ses quatre derniers caractères', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ creditorAccountLast4: '2606' });

    const fixture = await render(api);

    expect(text(fixture)).toContain('•••• 2606');
    // Le champ reste vide : l'IBAN ne revient d'aucune route, et le préremplir
    // demanderait de le faire redescendre.
    const iban = (fixture.nativeElement as HTMLElement).querySelector(
      'fold-input[label="IBAN"] input',
    );
    expect((iban as HTMLInputElement | null)?.value ?? '').toBe('');
  });

  it("désactive l'archivage quand l'entité est la SEULE en service, et nomme la sortie", async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ...COMPLETE, isLastActive: true });

    const fixture = await render(api);

    expect(archiveButton(fixture)?.disabled).toBe(true);
    // Ce qui DÉBLOQUE, pas l'interdit : le geste de sortie est écrit à côté du
    // bouton, et il s'ouvre depuis la fiche.
    expect(text(fixture)).toContain("C'est la seule entité en service.");
    expect(text(fixture)).toContain("Déclarez d'abord celle qui la remplace");
    expect(text(fixture)).toContain('Déclarer une entité');
  });

  it("laisse l'archivage actif dès qu'une autre entité est en service", async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ...COMPLETE, isLastActive: false });

    const fixture = await render(api);

    expect(archiveButton(fixture)?.disabled).toBe(false);
    expect(text(fixture)).not.toContain("C'est la seule entité en service.");
  });

  it("ouvre la déclaration d'une remplaçante depuis la fiche, sans la quitter", async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ...COMPLETE, isLastActive: true });
    const panels = new FakePanels();
    panels.result = {
      name: 'La Folie Douce 2',
      legalForm: 'SAS',
      siren: '552100555',
      rcs: '',
      shareCapitalCents: 1_000_000,
      vatNumber: '',
      address: {
        line1: '12 rue du Fournil',
        line2: '',
        postalCode: '73000',
        city: 'Chambéry',
        countryCode: 'FR',
      },
    };
    const fixture = await render(api, panels);

    const declareButton = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        'fold-danger-zone button',
      ),
    ].find((button) => (button.textContent ?? '').includes('Déclarer une entité'));
    declareButton?.click();
    await fixture.whenStable();

    expect(api.declared).toHaveLength(1);
    expect(api.declared[0]?.name).toBe('La Folie Douce 2');
  });

  it('une entité archivée propose de la remettre en service', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ ...COMPLETE, archivedAt: '2026-09-10T09:00:00.000Z', canCollect: false });

    const fixture = await render(api);

    expect(text(fixture)).toContain('Archivée');
    expect(text(fixture)).toContain('Remettre en service');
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
