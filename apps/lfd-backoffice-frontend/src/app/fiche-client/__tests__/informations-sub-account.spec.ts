import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { CompanyHierarchyView } from '@lfd/contracts';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import type { AdminCompanyDetail } from '../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { DeliveryAvailabilityService } from '../../b2b/reglages/delivery-availability.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { NotifyService } from '../../notify.service';
import { InformationsPage } from '../informations/informations-page';

function company(hierarchy: Partial<CompanyHierarchyView> = {}): AdminCompanyDetail {
  return {
    revision: 0,
    id: 'parent_1',
    reference: 'C-1',
    raisonSociale: 'Chalets SAS',
    enseigne: 'Chalets du Lac',
    formeJuridique: 'SAS',
    siret: '73282932000074',
    siren: '732829320',
    vatNumber: '',
    status: 'active',
    grantedTerms: [],
    requestedTerm: null,
    directDebitBlocked: false,
    primaryContact: {
      id: null,
      role: null,
      firstName: '',
      lastName: '',
      fonction: '',
      email: '',
      phone: '',
    },
    kbis: null,
    owner: null,
    hasOpenSupportRequest: false,
    parent: null,
    createdAt: '2026-07-30T10:00:00.000Z',
    declaredVia: null,
    piecesReached: [],
    chorusRouting: null,
    chorusService: null,
    chorusServicePayerIsPublic: false,
    payerSettlesOnAccount: false,
    activatedAt: null,
    warnings: [],
    activation: null,
    gate: { canActivate: false, blocking: [], checklist: [] },
    archivedAt: null,
    archivedByName: null,
    archiveReason: null,
    hasOrders: false,
    suspensionCause: null,
    vatNumberRequired: false,
    hasBankAccount: false,
    addresses: { billing: null, deliveries: [] },
    contacts: [],
    fulfillmentPreference: {
      method: null,
      pickupAddressId: null,
      deliveryAddressId: null,
      signatureRequired: false,
    },
    hierarchy: {
      parent: null,
      subAccounts: [],
      follows: [],
      groupWithoutDelivery: false,
      collectionForm: null,
      ...hierarchy,
    },
  };
}

const PRINCIPAL: AdminCompanyDetail = {
  ...company(),
  addresses: {
    billing: {
      id: 'b1',
      label: 'Siège',
      ligne1: '1 place du Lac',
      ligne2: '',
      codePostal: '74000',
      ville: 'Annecy',
      pays: 'France',
    },
    deliveries: [],
  },
  vatNumber: 'FR12732829320',
};

/** Le compte lu sous l'identifiant `child_1`, rattaché à `parent_1`. */
function child(follows: CompanyHierarchyView['follows']): AdminCompanyDetail {
  return {
    ...company({
      parent: { id: 'parent_1', enseigne: 'Chalets du Lac', status: 'active' },
      follows,
    }),
    id: 'child_1',
    raisonSociale: '',
    enseigne: 'Chalet Arolle',
    siret: '',
    siren: '',
  };
}

async function boot(
  fiche: AdminCompanyDetail,
  can: (permission: string) => boolean = () => true,
  onglet: string | null = null,
): Promise<ComponentFixture<InformationsPage>> {
  const query = convertToParamMap(onglet === null ? {} : { onglet });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { paramMap: convertToParamMap({ id: 'child_1' }), queryParamMap: query },
          queryParamMap: of(query),
        },
      },
      {
        provide: AdminCompaniesService,
        useValue: {
          getById: (id: string) => Promise.resolve(id === 'parent_1' ? PRINCIPAL : fiche),
        },
      },
      {
        provide: PickupAddressesService,
        useValue: { list: () => Promise.resolve([]), listFor: () => Promise.resolve([]) },
      },
      {
        provide: DeliveryAvailabilityService,
        useValue: {
          read: () =>
            Promise.resolve({
              openToB2b: true,
              openToB2c: true,
              windowMode: 'slot',
              updatedAt: null,
              updatedBy: null,
            }),
        },
      },
      { provide: PermissionsStore, useValue: { can } },
      {
        provide: NotifyService,
        useValue: { success: () => undefined, info: () => undefined, error: () => undefined },
      },
    ],
  });
  const fixture = TestBed.createComponent(InformationsPage);
  fixture.detectChanges();
  for (let turn = 0; turn < 3; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return fixture;
}

describe('InformationsPage — un SITE (suit la facturation)', () => {
  it('montre l’identité, la facturation et le règlement du principal, en lecture', async () => {
    const host = (await boot(child([{ aspect: 'billing', since: '2026-09-10T08:00:00.000Z' }])))
      .nativeElement as HTMLElement;

    expect(host.querySelector('[data-site-identity]')?.textContent).toContain('Chalets SAS');
    expect(host.querySelector('lfd-company-identity-card')).toBeNull();
    expect(host.querySelector('[data-billing-carried]')?.textContent).toContain('Chalets du Lac');
    expect(host.textContent).toContain('1 place du Lac');
    expect(host.querySelector('[data-site-payment]')?.textContent).toContain('par carte');
    expect(host.querySelector('[data-site-payment]')?.textContent).toContain(
      'Pas de commande au compte',
    );
    expect(host.querySelector('app-paiement-section')).toBeNull();
  });

  /**
   * Régression : la note d'un site ne disait pas si « au compte » lui était
   * ouvert, et la boutique affichait « Non accordé » pour un site dont le
   * principal avait le crédit.
   */
  it('dit que le site commande au compte quand son payeur a le crédit', async () => {
    const site = {
      ...child([{ aspect: 'billing', since: '2026-09-10T08:00:00.000Z' }]),
      payerSettlesOnAccount: true,
    };
    const host = (await boot(site)).nativeElement as HTMLElement;
    expect(host.querySelector('[data-site-payment]')?.textContent).toContain(
      'Ce site commande au compte',
    );
  });

  /**
   * Régression : la note d'un site de nos restaurants disait « Le site règle par
   * carte à la commande », alors que la carte est refusée à un payeur maison.
   */
  it('dit qu’un site de nos restaurants ne règle rien, ni au compte ni par carte', async () => {
    const site = {
      ...child([{ aspect: 'billing', since: '2026-09-10T08:00:00.000Z' }]),
      payerIsInHouse: true,
    };
    const note = ((await boot(site)).nativeElement as HTMLElement).querySelector(
      '[data-site-payment]',
    )?.textContent;

    expect(note).toContain('Restaurant maison');
    expect(note).not.toContain('règle par carte à la commande');
  });

  it('n’a plus de case « facturation », et met la case « contacts » dans la carte Contacts', async () => {
    const host = (await boot(child([{ aspect: 'billing', since: '2026-09-10T08:00:00.000Z' }])))
      .nativeElement as HTMLElement;
    const toggles = [...host.querySelectorAll('app-follow-parent-toggle')];
    expect(toggles).toHaveLength(1);
    expect(toggles[0]?.closest('lfd-company-contacts-card')).not.toBeNull();
  });
});

describe('InformationsPage — une ENTITÉ (ne suit pas la facturation)', () => {
  /**
   * Régression : la fiche ne passait plus l'identifiant de la société à la
   * section de paiement (2026-10-20, `4f49992e0`) ; elle se croyait en
   * ouverture de compte et cachait le RIB et le mandat de tous les clients.
   */
  it('ouvre le RIB et le mandat de la société, pas le mode ouverture', async () => {
    const host = (await boot({ ...child([]), grantedTerms: ['monthly'] }))
      .nativeElement as HTMLElement;

    expect(host.querySelector('.pm-later')).toBeNull();
    expect(host.querySelector('app-bank-account-section')).not.toBeNull();
  });

  it('reste la fiche d’un client : identité, facturation et paiement propres', async () => {
    const host = (await boot(child([]))).nativeElement as HTMLElement;

    expect(host.querySelector('[data-site-identity]')).toBeNull();
    expect(host.querySelector('lfd-company-identity-card')).not.toBeNull();
    expect(host.querySelector('[data-billing-carried]')).toBeNull();
    expect(host.querySelector('app-paiement-section')).not.toBeNull();
    const toggles = [...host.querySelectorAll('app-follow-parent-toggle')];
    expect(toggles).toHaveLength(1);
    expect(toggles[0]?.closest('lfd-company-contacts-card')).not.toBeNull();
  });
});

/**
 * Régression : la page passait `canManage` à `true` en dur ; un lecteur
 * (`b2b_companies:read`, comptabilité, support) voyait des actions que le
 * serveur refusait (audit livraisons, § 3.3, 2026-10-07).
 */
describe('InformationsPage — qui ne tient que la lecture', () => {
  it('ne reçoit ni les actions d’identité, ni celles des interlocuteurs, ni celles des adresses', async () => {
    const fixture = await boot(child([]), (permission) => permission !== 'b2b_companies:write');
    const managed = (selector: string): unknown =>
      fixture.debugElement
        .query((node) => node.name === selector)
        ?.componentInstance?.canManage?.();

    expect(managed('lfd-company-identity-card')).toBe(false);
    expect(managed('lfd-company-contacts-card')).toBe(false);
    expect(managed('lfd-company-addresses-card')).toBe(false);
  });
});

/**
 * Un compte ACTIF au règlement différé sans mandat : rien ne bloque, mais
 * l'encart doit parler — sans annoncer un dossier complet au-dessus du manque.
 */
describe('InformationsPage — un compte actif au règlement différé sans mandat', () => {
  const owed = (hasBankAccount: boolean): AdminCompanyDetail => ({
    ...child([]),
    grantedTerms: ['monthly'],
    warnings: [{ kind: 'mandat_absent', since: null }],
    gate: { canActivate: true, blocking: [], checklist: [] },
    hasBankAccount,
  });

  it('réclame le RIB, et dit que le compte reste actif', async () => {
    const host = (await boot(owed(false))).nativeElement as HTMLElement;
    const checklist = host.querySelector('lfd-company-activation-checklist');

    expect(checklist?.textContent).toContain('RIB du client');
    expect(checklist?.textContent).not.toContain('Mandat SEPA signé');
    expect(checklist?.textContent).toContain('Le compte reste actif');
    expect(checklist?.textContent).not.toContain('Le dossier est complet');
  });

  it('réclame le mandat une fois le RIB enregistré', async () => {
    const host = (await boot(owed(true))).nativeElement as HTMLElement;
    const checklist = host.querySelector('lfd-company-activation-checklist');

    expect(checklist?.textContent).toContain('Mandat SEPA signé');
    expect(checklist?.textContent).not.toContain('RIB du client');
  });

  it('se tait quand le mandat est actif', async () => {
    const host = (await boot({ ...owed(true), warnings: [] })).nativeElement as HTMLElement;
    expect(host.querySelector('lfd-company-activation-checklist')).toBeNull();
  });
});

/**
 * Le mode de facturation se règle ICI depuis le 2026-10-21 (demande de Hugo) :
 * sous les conditions de règlement qu'il rythme, et plus dans Facturation.
 */
describe('InformationsPage — le mode de facturation', () => {
  it('porte la carte du mode, après la section de paiement', async () => {
    const host = (await boot(child([]))).nativeElement as HTMLElement;
    const card = host.querySelector('app-payer-billing-mode-card');
    const payment = host.querySelector('app-paiement-section');

    expect(card).not.toBeNull();
    expect(payment).not.toBeNull();
    expect(
      payment !== null && card !== null
        ? payment.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING
        : 0,
    ).toBeTruthy();
  });
});

describe('InformationsPage — la carte du service Chorus', () => {
  const SITE = [{ aspect: 'billing' as const, since: '2026-09-10T08:00:00.000Z' }];

  /**
   * Régression : la carte s'offrait sur tout site qui suivait la facturation
   * d'un principal, même privé, et le serveur refusait l'enregistrement.
   */
  it('ne s’offre pas sur un site dont le payeur est privé', async () => {
    const host = (await boot(child(SITE))).nativeElement as HTMLElement;

    expect(host.querySelector('app-chorus-service-card')).toBeNull();
  });

  it('s’offre quand le serveur dit le payeur public', async () => {
    const host = (await boot({ ...child(SITE), chorusServicePayerIsPublic: true }))
      .nativeElement as HTMLElement;

    expect(host.querySelector('app-chorus-service-card')).not.toBeNull();
  });
});

describe('InformationsPage — les onglets', () => {
  const labels = (host: HTMLElement): string[] =>
    [...host.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim() ?? '');
  const shown = (host: HTMLElement): HTMLElement | null =>
    host.querySelector<HTMLElement>('fold-tab-panel:not([hidden])');

  it('offre les cinq sujets, ouverts sur Identité', async () => {
    const host = (await boot(child([]))).nativeElement as HTMLElement;

    expect(labels(host)).toEqual([
      'Identité',
      'Utilisateurs',
      'Facturation et paiement',
      'Livraison et retrait',
      'Zone de danger',
    ]);
    expect(shown(host)?.querySelector('lfd-company-identity-card')).not.toBeNull();
  });

  it('ouvre l’onglet de l’adresse, avec l’adresse de facturation près du paiement', async () => {
    const host = (await boot(child([]), () => true, 'facturation-paiement'))
      .nativeElement as HTMLElement;

    expect(shown(host)?.textContent).toContain('Aucune adresse de facturation renseignée');
    expect(shown(host)?.querySelector('app-paiement-section')).not.toBeNull();
  });

  it('ne parle plus de facturation dans Livraison', async () => {
    const host = (await boot(child([]), () => true, 'livraison')).nativeElement as HTMLElement;

    expect(shown(host)?.textContent).toContain('Adresses de livraison');
    expect(shown(host)?.textContent).not.toContain('Aucune adresse de facturation');
  });

  it('retire la zone de danger d’un compte supprimé, et retombe sur Identité', async () => {
    const archived = { ...child([]), archivedAt: '2026-09-10T08:00:00.000Z' };
    const host = (await boot(archived, () => true, 'danger')).nativeElement as HTMLElement;

    expect(labels(host)).not.toContain('Zone de danger');
    expect(shown(host)?.querySelector('lfd-company-identity-card')).not.toBeNull();
  });
});

describe('InformationsPage — l’encart au téléphone', () => {
  const owed = (status: AdminCompanyDetail['status']): AdminCompanyDetail => ({
    ...child([]),
    status,
    grantedTerms: ['monthly'],
    warnings: [{ kind: 'mandat_absent', since: null }],
    gate: { canActivate: true, blocking: [], checklist: [] },
  });
  const phone = (): void => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };
  afterEach(() => vi.unstubAllGlobals());

  it('tient sur une ligne pour un compte actif, et se déplie au toucher', async () => {
    phone();
    const fixture = await boot(owed('active'));
    const host = fixture.nativeElement as HTMLElement;
    const line = host.querySelector<HTMLButtonElement>('.checklist-fold button');

    expect(line?.textContent).toContain('Dossier incomplet · 1 action à mener');
    expect(host.querySelector('lfd-company-activation-checklist')).toBeNull();

    line?.click();
    fixture.detectChanges();
    expect(host.querySelector('lfd-company-activation-checklist')?.textContent).toContain(
      'RIB du client',
    );
  });

  it('s’ouvre d’office pour un compte en attente', async () => {
    phone();
    const host = (await boot(owed('pending'))).nativeElement as HTMLElement;

    expect(host.querySelector('.checklist-fold button')?.getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(host.querySelector('lfd-company-activation-checklist')).not.toBeNull();
  });

  it('laisse la barre des onglets seule sous le bandeau quand rien ne manque', async () => {
    phone();
    const host = (await boot({ ...owed('active'), grantedTerms: [], warnings: [] }))
      .nativeElement as HTMLElement;

    expect(host.querySelector('.glued')).not.toBeNull();
    expect(host.querySelector('.checklist-band')).toBeNull();
    expect(host.querySelector('fold-tabs')).not.toBeNull();
  });

  it('n’affiche ni la carte d’état ni la référence d’un compte actif, et garde la pause', async () => {
    phone();
    const host = (await boot(owed('active'))).nativeElement as HTMLElement;

    expect(host.querySelector('app-activation-aside')).toBeNull();
    expect(host.querySelector('lfd-company-reference-card')).toBeNull();
    const zone = host.querySelector('app-account-termination-zone')?.textContent;
    expect(zone).toContain('Mettre en pause');
    expect(zone).toContain('Résilier le compte');
  });

  it('garde la carte d’un compte suspendu, qui rend l’accès', async () => {
    phone();
    const host = (await boot(owed('suspended'))).nativeElement as HTMLElement;

    expect(host.querySelector('app-activation-aside')?.textContent).toContain(
      'Réactiver le compte',
    );
  });
});

describe('InformationsPage — l’adresse de facturation', () => {
  /** Régression : sous un créneau inconnu de fold, « Modifier » tombait dans le corps de la carte. */
  it('porte son titre dans la carte, et son geste sur la ligne du titre', async () => {
    const host = (await boot(company())).nativeElement as HTMLElement;
    const section = [...host.querySelectorAll('fold-card fold-page-section')].find((node) =>
      node.textContent?.includes('Adresse de facturation'),
    );

    expect(section?.querySelector('button')?.textContent).toMatch(/Modifier|Renseigner/);
    expect(section?.querySelector('.section-body button')).toBeNull();
  });
});

describe('InformationsPage — les retraits de paiement', () => {
  it('vivent dans l’onglet Danger, et plus sous les moyens de paiement', async () => {
    const fixture = await boot({ ...company(), grantedTerms: ['monthly'] });
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('app-paiement-section fold-danger-zone')).toBeNull();
    expect(host.querySelector('app-payment-removals-zone')?.textContent).toContain(
      'Retirer le paiement au compte',
    );
  });
});
