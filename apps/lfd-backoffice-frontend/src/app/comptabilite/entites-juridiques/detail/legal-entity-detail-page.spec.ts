import { FoldInputComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FoldPanelHostService, FoldPanelRef } from 'fold-ng';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  CorrectLegalEntityPayload,
  DeclareLegalEntityPayload,
  InvoiceIssuerView,
  LegalEntityView,
} from '@lfd/contracts';

import { CardAccountsService } from '../../card-accounts.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { LegalEntityRecordsService } from '../../legal-entity-records.service';
import { PermissionsStore } from '../../../auth/permissions.store';
import { LegalEntityDetailPage } from './legal-entity-detail-page';
import type { MandatePanelData } from './mandate-panel/mandate-panel';

/**
 * Ce que ces cas tiennent, et que ni `tsc` ni le build AOT ne peuvent dire :
 *
 * - **la fiche Finance se charge chez `legal-entities`** et ne porte plus les
 *   cartes du prélèvement LFC — un lien y mène, à qui a le droit ;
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

class FakeLegalEntities {
  row: LegalEntityView = entity();
  /** Les déclarations reçues — la sortie offerte quand l'archivage est fermé. */
  readonly declared: DeclareLegalEntityPayload[] = [];

  one(): Promise<LegalEntityView> {
    return Promise.resolve(this.row);
  }

  /** Les lectures de l'émetteur et du logo — routes servies sous `b2b_accounting` seul. */
  readonly issuerReads: string[] = [];
  readonly logoReads: string[] = [];

  invoiceIssuer(id: string): Promise<InvoiceIssuerView> {
    this.issuerReads.push(id);
    return Promise.resolve({
      legalEntityId: id,
      invoicePaymentTerms: this.row.invoicePaymentTerms,
      invoicePrefix: this.row.invoicePrefix,
      invoicePrefixFrozen: this.row.invoicePrefixFrozen,
      transferDueDaysAfterIssue: this.row.transferDueDaysAfterIssue,
      missingToInvoice: this.row.missingToInvoice,
    });
  }

  logo(id: string): Promise<Blob> {
    this.logoReads.push(id);
    return Promise.resolve(new Blob(['png']));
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
  granted: boolean | ((permission: string) => boolean) = true,
  cardAccounts = { list: vi.fn(() => Promise.resolve([])) },
): Promise<ComponentFixture<LegalEntityDetailPage>> {
  TestBed.configureTestingModule({
    imports: [LegalEntityDetailPage],
    // `fold-back-link` porte un `routerLink` : sans routeur, son injection de
    // `ActivatedRoute` fait échouer la page entière.
    providers: [
      { provide: LegalEntitiesService, useValue: api },
      { provide: FoldPanelHostService, useValue: panels },
      { provide: LegalEntityRecordsService, useValue: api },
      { provide: CardAccountsService, useValue: cardAccounts },
      {
        provide: PermissionsStore,
        useValue: { can: typeof granted === 'boolean' ? () => granted : granted },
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
    // Les cartes de la facturation ont leurs propres champs : hors sujet ici.
    const inputs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('fold-input'),
    ].filter((field) => field.closest('app-invoice-terms-card, app-invoice-prefix-card') === null);

    expect(text(fixture)).toContain('FR72ZZZ123456');
    // Les seuls champs restants sont ceux du COMPTE — la recopie du RIB. Un
    // champ ICS ouvert promettrait un geste que le serveur refuse en 409.
    expect(inputs.map((field) => field.getAttribute('label'))).toEqual([
      'Numéro de TVA intracommunautaire',
      'Titulaire du compte',
      'Adresse',
      'Complément',
      'Code postal',
      'Ville',
      'Pays',
      'IBAN',
      'BIC',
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

  it('dit ce qui manque pour encaisser, rédigé par le serveur', async () => {
    const fixture = await render(new FakeLegalEntities());

    expect(text(fixture)).toContain('Incomplète');
    expect(text(fixture)).toContain("l'identifiant créancier (ICS)");
  });

  it('ne porte plus les cartes du prélèvement LFC', async () => {
    const fixture = await render(new FakeLegalEntities());
    const host = fixture.nativeElement as HTMLElement;

    for (const card of [
      'app-sample-mandate-actions',
      'app-mandate-settings-card',
      'app-billing-modes-card',
      'app-collection-settings-card',
      'app-transfer-due-card',
    ]) {
      expect(host.querySelector(card)).toBeNull();
    }
  });

  it('porte le logo, les mentions et le préfixe des factures, lus chez l’émetteur', async () => {
    const api = new FakeLegalEntities();
    const fixture = await render(api);
    const host = fixture.nativeElement as HTMLElement;

    expect(api.issuerReads).toEqual(['le1']);
    expect(host.querySelector('app-legal-entity-logo-card')).not.toBeNull();
    expect(host.querySelector('app-invoice-terms-card')).not.toBeNull();
    expect(host.querySelector('app-invoice-prefix-card')).not.toBeNull();
  });

  it('sans b2b_accounting:read : ni carte de la facturation ni du logo, et aucun appel', async () => {
    const api = new FakeLegalEntities();
    api.row = entity({ hasLogo: true });
    const fixture = await render(api, new FakePanels(), false);
    const host = fixture.nativeElement as HTMLElement;

    expect(api.issuerReads).toEqual([]);
    expect(api.logoReads).toEqual([]);
    expect(host.querySelector('app-legal-entity-logo-card')).toBeNull();
    expect(host.querySelector('app-invoice-terms-card')).toBeNull();
    expect(host.querySelector('app-invoice-prefix-card')).toBeNull();
  });

  it('sans `payment_accounts:read`, ni carte des comptes de carte ni appel', async () => {
    const cardAccounts = { list: vi.fn(() => Promise.resolve([])) };
    const without = await render(
      new FakeLegalEntities(),
      new FakePanels(),
      (permission) => permission !== 'payment_accounts:read',
      cardAccounts,
    );
    const card = 'app-card-accounts-card';
    expect((without.nativeElement as HTMLElement).querySelector(card)).toBeNull();
    expect(cardAccounts.list).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const withRight = await render(new FakeLegalEntities(), new FakePanels(), true, cardAccounts);
    expect((withRight.nativeElement as HTMLElement).querySelector(card)).not.toBeNull();
    expect(cardAccounts.list).toHaveBeenCalledOnce();
  });

  it('une lecture de l’émetteur en échec laisse la fiche et le dit', async () => {
    const api = new FakeLegalEntities();
    api.invoiceIssuer = (): Promise<InvoiceIssuerView> => Promise.reject(new Error('500'));
    const fixture = await render(api);
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-issuer-failed]')).not.toBeNull();
    expect(host.querySelector('app-invoice-terms-card')).toBeNull();
    expect(text(fixture)).toContain('Identité');
  });

  it('mène au prélèvement La Folie Coffee de l’entité', async () => {
    const fixture = await render(new FakeLegalEntities());
    const link = (fixture.nativeElement as HTMLElement).querySelector('[data-collection-link]');

    expect(link?.getAttribute('href')).toBe('/comptabilite/entites/le1/prelevement');
  });

  it('n’offre pas le lien sans le droit de la Comptabilité LFC', async () => {
    const fixture = await render(new FakeLegalEntities(), new FakePanels(), false);

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-collection-link]'),
    ).toBeNull();
  });
});
