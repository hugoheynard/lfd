import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { PickupAddressView } from '@lfd/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { CompanyOpened } from '../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../notify.service';
import { PermissionsStore } from '../../auth/permissions.store';
import { PayerBillingModeService } from '../facturation/payer-billing-mode.service';
import { DeliveryAvailabilityService } from '../../b2b/reglages/delivery-availability.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { FicheClientFacade } from '../informations/fiche-client.facade';
import { InformationsPage } from '../informations/informations-page';

/** Toutes les pièces exigées : le cas le plus bavard pour la synthèse. */
const CREATED: CompanyOpened = {
  id: 'cmp_1',
  holder: 'attached',
  mailSent: true,
};

interface Harness {
  readonly page: InformationsPage;
  /** Le DOM rendu : certains contrats se jouent à l'écran, pas dans un signal. */
  readonly fixture: ComponentFixture<InformationsPage>;
  /** La façade : ce que la page lit et déclenche. */
  readonly fiche: FicheClientFacade;
  readonly create: ReturnType<typeof vi.fn>;
  readonly navigate: ReturnType<typeof vi.fn>;
  readonly errors: unknown[];
  readonly said: string[];
  readonly modes: { entity: string; company: string; mode: string }[];
  /** Les accords posés à l'ouverture : `société:termes:moyen`. */
  readonly grants: string[];
}

/** Le mode, posé par la route du premier choix : on peut le faire refuser. */
let refuseMode: unknown = null;
let refuseGrant = false;
/** Les notes neutres de la dernière page montée. */
let informed: string[] = [];

/**
 * Monte la page **sans identifiant de route** — c'est ce qui la met en mode
 * ouverture, exactement comme la route `/comptes-clients/nouveau`.
 */
async function setup(create = vi.fn(() => Promise.resolve(CREATED))): Promise<Harness> {
  const errors: unknown[] = [];
  const said: string[] = [];
  const modes: { entity: string; company: string; mode: string }[] = [];
  const grants: string[] = [];
  informed = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      {
        provide: AdminCompaniesService,
        useValue: {
          create,
          // La fiche s'ouvre sur le compte créé ; son détail n'est pas le sujet.
          getById: () => Promise.resolve(undefined),
          billingModeEntities: () => Promise.resolve([{ id: 'le1', name: 'La Folie Douce' }]),
          setInitialBillingMode: (
            company: string,
            payload: { legalEntityId: string; mode: string },
          ): Promise<void> => {
            if (refuseMode !== null) {
              return Promise.reject(refuseMode);
            }
            modes.push({ entity: payload.legalEntityId, company, mode: payload.mode });
            return Promise.resolve();
          },
          grantTerms: (company, terms, _revision, means): Promise<void> => {
            if (refuseGrant) {
              return Promise.reject(new Error('refusé'));
            }
            grants.push(`${company}:${terms.join()}:${String(means)}`);
            return Promise.resolve();
          },
        } satisfies Pick<
          AdminCompaniesService,
          'grantTerms' | 'create' | 'getById' | 'billingModeEntities' | 'setInitialBillingMode'
        >,
      },
      {
        provide: PickupAddressesService,
        useValue: {
          list: (): Promise<readonly PickupAddressView[]> => Promise.resolve([]),
        } satisfies Pick<PickupAddressesService, 'list'>,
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
        } satisfies Pick<DeliveryAvailabilityService, 'read'>,
      },
      {
        provide: NotifyService,
        useValue: {
          success: (message: string): void => {
            said.push(message);
          },
          info: (message: string): void => {
            informed.push(message);
          },
          error: (error: unknown, fallback?: string): void => {
            errors.push(error ?? fallback);
          },
        } satisfies Pick<NotifyService, 'success' | 'info' | 'error'>,
      },
      {
        provide: PermissionsStore,
        useValue: { can: (): boolean => true },
      },
      {
        provide: PayerBillingModeService,
        // Le premier choix ne passe plus par la route comptable : rien à lire ici.
        useValue: {},
      },
    ],
  });
  const fixture = TestBed.createComponent(InformationsPage);
  const page = fixture.componentInstance;
  // La page ne porte plus que sa saisie ; tout ce qu'elle lit vient de sa
  // façade, qu'on interroge donc directement.
  const fiche = fixture.debugElement.injector.get(FicheClientFacade);
  const navigate = vi.fn(() => Promise.resolve(true));
  vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(navigate);
  await Promise.resolve();
  await Promise.resolve();
  return { page, fixture, fiche, create, navigate, errors, said, modes, grants };
}

/** Remplit le bloc d'ouverture avec le minimum exigé. */
function fill(page: InformationsPage): void {
  page['identityDraft'].set({
    raisonSociale: '',
    enseigne: '  Le Comptoir  ',
    formeJuridique: '',
    siret: '',
    siren: '',
    vatNumber: '',
  });
  page['openingNature'].set('company');
  page['openingPayment'].set('per_order');
  page['openingMode'].set({ kind: 'chosen', legalEntityId: 'le1', mode: 'weekly' });
  page['holder'].set({
    firstName: 'Jean',
    lastName: 'Dupont',
    email: 'jean@exemple.fr',
    phone: '',
  });
}

describe('InformationsPage — ouverture d’un compte', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    refuseMode = null;
  });

  it("ne conclut pas à « introuvable » quand il n'y a pas d'identifiant", async () => {
    const { fiche } = await setup();
    // L'absence d'id est ATTENDUE ici : c'est un compte qu'on ouvre, pas un
    // compte manquant.
    expect(fiche.draft()).toBe(true);
    expect(fiche.state()).toBe('ready');
  });

  it('ne réclame que ce qui OUVRE — pas le dossier d’activation', async () => {
    // Réclamer KBIS, adresses et règlement devant un formulaire vide faisait
    // passer pour bloquant ce qui ne l'est pas : un compte s'ouvre sans papiers.
    const { page, fiche } = await setup();
    expect(page['checklistSteps']().map((step) => step.key)).toEqual(['enseigne']);

    // Rien n'est réuni : le compte ne peut évidemment pas être activé.
    expect(fiche.canActivate()).toBe(false);
  });

  it("n'exige QUE le nom d'usage — ni papiers, ni détenteur", async () => {
    const { page } = await setup();
    expect(page['canCreate']()).toBe(false);

    // L'ENSEIGNE suffit : ni raison sociale, ni forme juridique, ni SIRET, ni
    // adresse du gérant. Le commercial est au téléphone avec le client — et ce
    // qui bloque ici bloque une saisie faite pendant l'appel, donc un compte qui
    // ne sera jamais ouvert.
    page['identityDraft'].set({
      raisonSociale: '',
      enseigne: 'Le Comptoir',
      formeJuridique: '',
      siret: '',
      siren: '',
      vatNumber: '',
    });

    expect(page['canCreate']()).toBe(true);
  });

  it('ouvre sans détenteur, et n’envoie alors AUCUN contact', async () => {
    // Le serveur distingue « pas de détenteur » d'un contact aux champs vides :
    // lui poster une coquille ferait échouer la validation de l'adresse.
    const { page, create } = await setup();
    page['identityDraft'].set({
      raisonSociale: '',
      enseigne: 'Le Comptoir',
      formeJuridique: '',
      siret: '',
      siren: '',
      vatNumber: '',
    });
    page['openingNature'].set('company');
    page['openingPayment'].set('per_order');
    page['openingMode'].set({ kind: 'not-required' });

    await page['createAccount']();

    expect(create).toHaveBeenCalledWith({
      intentKey: expect.any(String),
      identity: {
        raisonSociale: '',
        enseigne: 'Le Comptoir',
        formeJuridique: '',
        siret: '',
        siren: '',
        vatNumber: '',
      },
      contact: undefined,
    });
  });

  it('ouvre le compte, rogne la saisie, et enchaîne sur sa fiche', async () => {
    const { page, create, navigate } = await setup();
    fill(page);
    await page['createAccount']();

    expect(create).toHaveBeenCalledWith({
      intentKey: expect.any(String),
      identity: {
        raisonSociale: '',
        enseigne: 'Le Comptoir',
        formeJuridique: '',
        siret: '',
        siren: '',
        vatNumber: '',
      },
      contact: {
        firstName: 'Jean',
        lastName: 'Dupont',
        fonction: '',
        // Le détenteur ne choisit pas son rôle : le serveur pose `owner`.
        role: '',
        email: 'jean@exemple.fr',
        phone: '',
      },
    });
    expect(navigate).toHaveBeenCalledWith(['/comptes-clients', 'cmp_1', 'informations'], {
      replaceUrl: true,
    });
  });

  it('n’ouvre pas tant que le mode de facturation n’est pas choisi', async () => {
    const { page, fixture, create } = await setup();
    fill(page);
    page['openingMode'].set({ kind: 'missing' });
    fixture.detectChanges();

    expect(page['canOpen']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-opening-mode-missing]')).not.toBeNull();
    await page['createAccount']();
    expect(create).not.toHaveBeenCalled();
  });

  it('pose le mode choisi chez l’entité, juste après l’ouverture', async () => {
    const { page, modes, said } = await setup();
    fill(page);
    await page['createAccount']();

    expect(modes).toEqual([{ entity: 'le1', company: 'cmp_1', mode: 'weekly' }]);
    expect(said).toContain('Mode de facturation : Hebdomadaire.');
  });

  it('un mode refusé le dit : le compte existe, son mode reste « non choisi »', async () => {
    refuseMode = new Error('refusé');
    const { page, errors, navigate } = await setup();
    fill(page);
    await page['createAccount']();

    expect(errors).toEqual([
      "Le compte existe, mais le mode « Hebdomadaire » n'a pas pu être enregistré. " +
        'Il reste « non choisi » : choisissez-le sur la fiche, carte « Mode de facturation ».',
    ]);
    // Le compte est ouvert : on va quand même sur sa fiche, où le mode se règle.
    expect(navigate).toHaveBeenCalled();
  });

  it('un mode déjà choisi (409) n’est pas une erreur : une note neutre, pas d’alerte', async () => {
    refuseMode = new HttpErrorResponse({
      status: 409,
      error: { code: 'accounting.payer_mode.already_chosen', message: 'Déjà choisi.' },
    });
    const { page, errors, said, navigate } = await setup();
    fill(page);
    await page['createAccount']();

    expect(errors).toEqual([]);
    expect(said).not.toContain('Mode de facturation : Hebdomadaire.');
    expect(informed).toContain('Le mode était déjà choisi.');
    expect(navigate).toHaveBeenCalled();
  });

  it('garde la saisie à l’écran quand l’ouverture échoue', async () => {
    const boom = new Error('SIRET déjà connu');
    const { page, fiche, navigate, errors } = await setup(vi.fn(() => Promise.reject(boom)));
    fill(page);
    await page['createAccount']();

    expect(errors).toEqual([boom]);
    expect(navigate).not.toHaveBeenCalled();
    // Refaire la saisie après un refus serait une punition pour une erreur qui
    // n'est pas celle du commercial.
    expect(page['identityDraft']().enseigne).toBe('  Le Comptoir  ');
    expect(fiche.creating()).toBe(false);
  });
});

describe('Comment il paie se choisit à l’ouverture', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    refuseMode = null;
    refuseGrant = false;
  });

  it('rien n’est coché : le compte ne s’ouvre pas, et l’écran dit pourquoi', async () => {
    const { page, fixture } = await setup();
    fill(page);
    page['openingPayment'].set(null);
    fixture.detectChanges();

    expect(page['canOpen']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-opening-payment-missing]')).not.toBeNull();
  });

  it('au compte : l’accord part avec son moyen, après le mode', async () => {
    const { page, grants, modes } = await setup();
    fill(page);
    page['openingPayment'].set('bank_transfer');
    await page['createAccount']();

    expect(modes).toHaveLength(1);
    expect(grants).toEqual(['cmp_1:monthly:bank_transfer']);
  });

  it('à la commande : rien à accorder ; un organisme public n’a pas ce choix', async () => {
    const { page, fixture, grants } = await setup();
    fill(page);
    await page['createAccount']();
    expect(grants).toEqual([]);

    page['openingPayment'].set(null);
    page['chooseNature']('public');
    page['identityDraft'].update((draft) => ({ ...draft, formeJuridique: 'public_state' }));
    fixture.detectChanges();
    expect(page['canOpen']()).toBe(true);
  });

  it('un accord refusé le dit : le compte existe, on va sur sa fiche', async () => {
    refuseGrant = true;
    const { page, errors, navigate } = await setup();
    fill(page);
    page['openingPayment'].set('sepa_debit');
    await page['createAccount']();

    expect(String(errors[0])).toContain("n'a pas pu être accordé");
    expect(navigate).toHaveBeenCalled();
  });
});

describe('La nature du compte se choisit à l’ouverture', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    refuseMode = null;
  });

  it('rien n’est coché : le compte ne s’ouvre pas, et l’écran dit pourquoi', async () => {
    const { page, fixture, create } = await setup();
    fill(page);
    page['openingNature'].set(null);
    fixture.detectChanges();

    expect(page['canOpen']()).toBe(false);
    expect(
      fixture.nativeElement.querySelector('[data-opening-nature-missing]')?.textContent,
    ).toContain('entreprise ou organisme public');
    await page['createAccount']();
    expect(create).not.toHaveBeenCalled();
  });

  it('un organisme public exige sa catégorie juridique pour ouvrir', async () => {
    const { page } = await setup();
    fill(page);
    page['chooseNature']('public');
    expect(page['canOpen']()).toBe(false);

    page['identityDraft'].update((draft) => ({ ...draft, formeJuridique: 'public_state' }));
    expect(page['canOpen']()).toBe(true);
  });

  it('changer de nature efface une forme de l’autre nature', async () => {
    const { page } = await setup();
    page['identityDraft'].update((draft) => ({ ...draft, formeJuridique: 'sas' }));
    page['chooseNature']('public');
    expect(page['identityDraft']().formeJuridique).toBe('');
  });
});

describe("Le bouton d'ouverture dit pourquoi il est éteint", () => {
  /**
   * Un commercial commence souvent par le détenteur — c'est la personne qu'il a
   * au téléphone. Il se retrouvait devant un bouton gris dont la cause (le champ
   * enseigne, vide) était en haut de l'écran, hors de son regard.
   */
  it("affiche la raison tant que l'enseigne manque", async () => {
    const { fixture } = await setup();
    fixture.detectChanges();

    const blocker = fixture.nativeElement.querySelector('.open-blocker');
    expect(blocker?.textContent?.trim()).toBe("Saisissez l'enseigne pour ouvrir le compte.");
  });

  it('retire la raison dès que le champ est rempli', async () => {
    const { page, fixture } = await setup();
    fill(page);
    fixture.detectChanges();

    // Reste, le cas échéant, la raison suivante : le mode de facturation.
    expect(fixture.nativeElement.querySelector('.open-blocker')?.textContent ?? '').not.toContain(
      "Saisissez l'enseigne",
    );
  });
});
