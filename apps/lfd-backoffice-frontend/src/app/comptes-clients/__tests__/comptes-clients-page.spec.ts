import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PayerMeansToConfirm, PortfolioMetricsView } from '@lfd/backoffice-contracts';

import { PendingAlertsService } from '../../shared/alerts/pending-alerts.service';
import { PortfolioMetricsService } from '../portfolio-metrics.service';
import { AdminCompaniesService } from '../admin-companies.service';
import type { AdminCompany, CompanyStatus } from '../admin-company';
import { ComptesClientsPage } from '../comptes-clients-page';

/** Fabrique une société d'un statut donné (le reste des champs importe peu ici). */
function makeCompany(
  id: string,
  status: CompanyStatus,
  hasOpenSupportRequest = false,
): AdminCompany {
  return {
    id,
    reference: `C-${id}`,
    raisonSociale: `Société ${id}`,
    enseigne: '',
    formeJuridique: 'SAS',
    siret: '12345678901234',
    siren: '',
    vatNumber: 'FR12345678901',
    status,
    grantedTerms: [],
    requestedTerm: null,
    directDebitBlocked: false,
    primaryContact: {
      role: null,
      id: null,
      firstName: 'A',
      lastName: 'B',
      fonction: '',
      email: '',
      phone: '',
    },
    kbis: null,
    owner: null,
    hasOpenSupportRequest,
    parent: null,
    createdAt: '2026-07-30T10:00:00.000Z',
    declaredVia: null,
    piecesReached: [],
    archivedAt: null,
    activatedAt: null,
    warnings: [],
  };
}

const COMPANIES: readonly AdminCompany[] = [
  makeCompany('1', 'pending'), // en attente de vérification
  makeCompany('2', 'pending', true), // assistance demandée
  makeCompany('3', 'active'),
  makeCompany('4', 'suspended'),
  makeCompany('5', 'terminated'),
];

/** Instancie la page avec un service qui renvoie `companies`, load() résolu. */
async function setup(
  companies: readonly AdminCompany[] = COMPANIES,
  counts: Promise<Readonly<Record<string, number>>> = Promise.resolve({}),
  archived: readonly AdminCompany[] = [],
  url = '/',
  means: () => Promise<readonly PayerMeansToConfirm[]> = () => Promise.resolve([]),
): Promise<ComptesClientsPage> {
  TestBed.configureTestingModule({
    providers: [
      // L'en-tête porte un `routerLink` vers la page de création : sans routeur,
      // le rendu du gabarit échoue avant la première assertion.
      provideRouter([{ path: '**', children: [] }]),
      {
        provide: AdminCompaniesService,
        useValue: {
          list: (): Promise<readonly AdminCompany[]> => Promise.resolve(companies),
          listArchived: (): Promise<readonly AdminCompany[]> => Promise.resolve(archived),
          meansToConfirm: means,
        } satisfies Pick<AdminCompaniesService, 'list' | 'listArchived' | 'meansToConfirm'>,
      },
      {
        provide: PortfolioMetricsService,
        useValue: {
          load: (): Promise<PortfolioMetricsView> => Promise.reject(new Error('hors service')),
        } satisfies Pick<PortfolioMetricsService, 'load'>,
      },
      {
        provide: PendingAlertsService,
        useValue: { counts: () => counts } satisfies Pick<PendingAlertsService, 'counts'>,
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl(url);
  const page = TestBed.createComponent(ComptesClientsPage).componentInstance;
  await Promise.resolve();
  await Promise.resolve();
  return page;
}

describe('ComptesClientsPage', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('« Inscrit seul · dossier incomplet » ne garde que les pending déclarées par le client', async () => {
    const page = await setup([
      { ...makeCompany('s', 'pending'), declaredVia: 'self' },
      { ...makeCompany('t', 'pending'), declaredVia: 'staff' },
      { ...makeCompany('u', 'pending'), declaredVia: null },
      { ...makeCompany('v', 'active'), declaredVia: 'self' },
    ]);
    page['onFilterChange']('self_signup');
    expect(page['filtered']().map((company) => company.id)).toEqual(['s']);
  });

  it('« Moyen à confirmer » dit combien, ne garde qu’eux, et ouvre la fiche où il se choisit', async () => {
    const page = await setup(COMPANIES, undefined, [], '/', () =>
      Promise.resolve([{ companyId: '3', name: 'Société 3' }]),
    );
    const label = () =>
      page['segments']().find((segment) => segment.value === 'means_to_confirm')?.label;
    await vi.waitFor(() => expect(label()).toBe('Moyen à confirmer · 1'));

    page['onFilterChange']('means_to_confirm');
    const [company] = page['filtered']();
    expect(page['filtered']()).toHaveLength(1);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page['open'](company as AdminCompany);
    expect(navigate).toHaveBeenCalledWith(['/comptes-clients', '3', 'informations'], {
      queryParams: { onglet: 'facturation-paiement' },
    });
  });

  it('une lecture en échec des moyens se dit, et laisse la liste', async () => {
    const page = await setup(COMPANIES, undefined, [], '/', () =>
      Promise.reject(new Error('réseau')),
    );
    page['onFilterChange']('means_to_confirm');

    expect(page['state']()).toBe('ready');
    expect(page['emptyState']().title).toContain('n’ont pas pu être lus');
  });

  it('« Supprimés » lit les comptes supprimés à part, sans les mêler à « Tous »', async () => {
    const page = await setup(COMPANIES, Promise.resolve({}), [makeCompany('x', 'pending')]);
    expect(page['filtered']().map((company) => company.id)).not.toContain('x');
    page['onFilterChange']('archived');
    await vi.waitFor(() => {
      expect(page['filtered']().map((company) => company.id)).toEqual(['x']);
    });
    page['onFilterChange']('all');
    expect(page['filtered']()).toHaveLength(5);
  });

  it('charge les sociétés et passe à ready', async () => {
    const page = await setup();
    expect(page['state']()).toBe('ready');
    expect(page['companies']()).toHaveLength(5);
  });

  it('sépare les deux files de pending pour les badges', async () => {
    const page = await setup();
    // company 1 = pending sans support, company 2 = pending + support ouvert.
    expect(page['awaitingActivationCount']()).toBe(1);
    expect(page['assistanceCount']()).toBe(1);
  });

  it('marque comme assistance un pending avec demande de support ouverte', async () => {
    const page = await setup();
    expect(page['isAssistance'](makeCompany('a', 'pending', false))).toBe(false);
    expect(page['isAssistance'](makeCompany('b', 'pending', true))).toBe(true);
  });

  it('ne marque pas assistance un non-pending même avec support ouvert', async () => {
    const page = await setup([makeCompany('9', 'active', true)]);
    expect(page['isAssistance'](makeCompany('9', 'active', true))).toBe(false);
    expect(page['assistanceCount']()).toBe(0);
  });

  it("montre tout quand le filtre est 'all'", async () => {
    const page = await setup();
    expect(page['filtered']()).toHaveLength(5);
  });

  it('ne garde que le statut sélectionné', async () => {
    const page = await setup();
    page['onFilterChange']('active');
    expect(page['filtered']().map((c) => c.status)).toEqual(['active']);

    page['onFilterChange']('pending');
    expect(page['filtered']()).toHaveLength(2);

    page['onFilterChange']('terminated');
    expect(page['filtered']().map((c) => c.id)).toEqual(['5']);
  });

  it('filtre par place dans la hiérarchie, combinable avec le statut', async () => {
    const sub = (id: string, status: CompanyStatus): AdminCompany => ({
      ...makeCompany(id, status),
      parent: { id: '3', enseigne: 'Principal' },
    });
    const page = await setup([...COMPANIES, sub('6', 'active'), sub('7', 'pending')]);

    page['onHierarchyChange']('sub');
    expect(page['filtered']().map((c) => c.id)).toEqual(['6', '7']);

    page['onFilterChange']('pending');
    expect(page['filtered']().map((c) => c.id)).toEqual(['7']);

    page['onFilterChange']('all');
    page['onHierarchyChange']('principal');
    expect(page['filtered']().map((c) => c.id)).toEqual(['3']);

    page['onHierarchyChange']('bogus');
    expect(page['hierarchy']()).toBe('principal');
  });

  it('compte les sous-comptes de chaque principal', async () => {
    const sub = (id: string): AdminCompany => ({
      ...makeCompany(id, 'active'),
      parent: { id: '3', enseigne: 'Principal' },
    });
    const page = await setup([...COMPANIES, sub('6'), sub('7')]);
    expect(page['subAccountsOf'](makeCompany('3', 'active'))).toBe(2);
    expect(page['subAccountsOf'](makeCompany('1', 'pending'))).toBe(0);
  });

  it('sans propriétaire propre, un sous-compte dit « Via le principal », un compte « Aucun »', async () => {
    const page = await setup();
    const sub: AdminCompany = {
      ...makeCompany('6', 'active'),
      parent: { id: '3', enseigne: 'Principal' },
    };
    expect(page['ownerAbsence'](sub)).toBe('Via le principal');
    expect(page['ownerAbsence'](makeCompany('1', 'pending'))).toBe('Aucun');
  });

  it('la recherche s’écrit dans l’adresse (?q=), et s’en retire quand on vide le champ', async () => {
    const page = await setup();
    const router = TestBed.inject(Router);

    page['onSearchChange']('chalet');
    await vi.waitFor(() => expect(router.url).toContain('q=chalet'));

    page['onSearchChange']('');
    await vi.waitFor(() => expect(router.url).not.toContain('q='));
  });

  it('la recherche se relit depuis l’adresse en arrivant sur l’écran', async () => {
    const page = await setup(COMPANIES, Promise.resolve({}), [], '/comptes-clients?q=bastille');
    expect(page['search']()).toBe('bastille');
  });

  it('ignore une valeur de filtre inconnue', async () => {
    const page = await setup();
    page['onFilterChange']('active');
    page['onFilterChange']('bogus');
    expect(page['filter']()).toBe('active');
  });

  it('porte la pastille sur les seuls comptes qui ont des alertes en attente', async () => {
    const page = await setup(COMPANIES, Promise.resolve({ '3': 2 }));

    expect(page['pendingAlertsOf'](makeCompany('3', 'active'))).toBe(2);
    // L'absence vaut zéro : le serveur n'envoie pas une ligne par compte pour
    // dire « rien ».
    expect(page['pendingAlertsOf'](makeCompany('1', 'pending'))).toBe(0);
  });

  it('affiche la liste même si le compte des alertes échoue', async () => {
    // La pastille est un rappel, pas la liste. La faire tomber avec elle
    // priverait le commercial de son écran de travail pour une décoration.
    const page = await setup(COMPANIES, Promise.reject(new Error('hors service')));

    expect(page['state']()).toBe('ready');
    expect(page['pendingAlertsOf'](makeCompany('3', 'active'))).toBe(0);
  });

  it('ne montre que la page courante, et rembobine quand on filtre', async () => {
    const page = await setup(COMPANIES);
    page['pageSize'].set(2);

    expect(page['paged']().map((c) => c.id)).toEqual(['1', '2']);

    page['page'].set(3);
    expect(page['paged']().map((c) => c.id)).toEqual(['5']);

    // Filtrer réduit la liste sous la page courante : sans recalage, l'écran
    // afficherait une page vide alors que le contenu est plus haut.
    page['onFilterChange']('active');
    expect(page['clampedPage']()).toBe(1);
    expect(page['paged']()).toHaveLength(1);
  });

  it('ouvre la fiche du compte depuis la ligne', async () => {
    const page = await setup();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    page['open'](makeCompany('7', 'active'));

    expect(navigate).toHaveBeenCalledWith(['/comptes-clients', '7']);
  });

  it("contextualise l'état vide au segment actif", async () => {
    const page = await setup([]);
    expect(page['emptyState']().title).toContain('Aucune société');

    page['onFilterChange']('suspended');
    expect(page['emptyState']().title).toContain('Suspendu');
  });

  describe('range les sous-comptes sous leur principal', () => {
    const named = (id: string, enseigne: string, parent: string | null = null): AdminCompany => ({
      ...makeCompany(id, 'active'),
      enseigne,
      parent: parent === null ? null : { id: parent, enseigne: 'Groupe' },
    });
    const GROUPED = [
      named('z', 'Zinc'),
      named('g', 'Groupe'),
      named('g2', 'Port', 'g'),
      named('g1', 'Gare', 'g'),
      named('e', 'Épicerie'),
    ];
    const ids = (page: ComptesClientsPage): readonly string[] => page['paged']().map((c) => c.id);

    it('par enseigne, dépliés d’office, et repliables', async () => {
      const page = await setup(GROUPED, Promise.resolve({ g1: 2 }));
      const group = GROUPED[1] as AdminCompany;
      expect(ids(page)).toEqual(['e', 'g', 'g1', 'g2', 'z']);
      expect(page['isNested'](GROUPED[2] as AdminCompany)).toBe(true);
      expect(page['resultSummary']()).toBeNull();
      expect(page['hiddenAlertsOf'](group)).toBe(0);

      page['toggleGroup'](group);
      expect(ids(page)).toEqual(['e', 'g', 'z']);
      expect(page['hiddenAlertsOf'](group)).toBe(2);
    });

    it('rouvre un groupe replié quand on cherche, le principal en contexte non compté', async () => {
      const page = await setup([...GROUPED.slice(0, 2), named('x', 'Quai', 'g')]);
      page['toggleGroup'](GROUPED[1] as AdminCompany);
      page['onSearchChange']('quai');

      expect(ids(page)).toEqual(['g', 'x']);
      expect(page['isContextOnly'](GROUPED[1] as AdminCompany)).toBe(true);
      expect(page['resultSummary']()).toBe('1 sous-compte pour « quai »');
      page['onSearchChange']('');
      page['onFilterChange']('active');
      expect(page['resultSummary']()).toBe('2 comptes · 1 sous-compte');
      expect(page['isFoldable'](GROUPED[1] as AdminCompany)).toBe(false);
    });

    it('ne coupe pas un groupe entre deux pages', async () => {
      const page = await setup(GROUPED);
      page['pageSize'].set(2);
      expect(ids(page)).toEqual(['e', 'g', 'g1', 'g2']);
      page['page'].set(2);
      expect(ids(page)).toEqual(['z']);
    });

    it('reste à plat sous « Sous-comptes »', async () => {
      const page = await setup(GROUPED);
      page['onHierarchyChange']('sub');
      expect(ids(page)).toEqual(['g1', 'g2']);
      expect(page['isNested'](GROUPED[2] as AdminCompany)).toBe(false);
    });
  });
});
