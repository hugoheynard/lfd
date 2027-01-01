import type { DebugElement } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import type {
  InvoiceRecapRowView,
  InvoiceRecapSummaryView,
  InvoiceRecapView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { IssuedInvoicesService } from '../issued-invoices.service';
import { periodLabel } from '../issued-invoice-format';
import { LedgerExportsService } from '../ledger-exports.service';
import { RetailSalesService } from '../retail-sales.service';
import { NO_FILTERS } from './recap-filters';
import { RecapDesFacturesPage } from './recap-des-factures-page';
import type { RecapRowMenu } from './recap-row-menu/recap-row-menu';

/** Des jours seulement affichés ou comparés entre eux : aucun n'est comparé à l'horloge. */
function row(overrides: Partial<InvoiceRecapRowView> & { invoiceId: string }): InvoiceRecapRowView {
  return {
    number: `FA-${overrides.invoiceId}`,
    kind: 'invoice',
    clientName: 'Le Bistrot',
    legalName: 'Bistrot du Port SARL',
    issuedOn: '2026-10-01',
    periodLabel: 'du 1er au 30 septembre 2026',
    totalTtcCents: 12_000,
    paymentMeans: 'sepa_debit',
    cycle: null,
    settlement: 'paid',
    unpaidReason: null,
    declarations: [],
    fileName: 'x.pdf',
    downloads: [],
    documentAvailable: true,
    ...overrides,
  };
}

const RECENT = [
  row({
    invoiceId: 'a',
    issuedOn: '2026-10-12',
    settlement: 'unpaid',
    unpaidReason: 'bank_return',
  }),
  row({
    invoiceId: 'b',
    issuedOn: '2026-10-20',
    clientName: null,
    legalName: 'Café Rouge SAS',
    paymentMeans: 'card',
    acquitted: true,
    declarations: [{ state: 'unpaid', byName: 'Léa Martin', at: '2026-10-21T08:00:00.000Z' }],
  }),
];
const OLDER = [
  row({
    invoiceId: 'c',
    issuedOn: '2026-09-05',
    kind: 'credit_note',
    totalTtcCents: 2_000,
    settlement: 'not_applicable',
  }),
];

const SUMMARY: InvoiceRecapSummaryView = {
  invoiceCount: 2,
  creditNoteCount: 0,
  netTtcCents: 24_000,
  settledTtcCents: 12_000,
  unpaidTtcCents: 12_000,
  unpaidCount: 1,
  shares: [{ kind: 'sepa_debit', totalTtcCents: 24_000 }],
};

/** La liste continue : le mois en cours, puis les précédents. */
const ALL = { mois: 'tous' };

interface Harness {
  readonly page: () => HTMLElement;
  readonly debug: (selector: string) => DebugElement;
  readonly asked: string[];
  readonly archives: { month: string; ids: readonly string[] }[];
  readonly declared: { invoiceId: string; state: string }[];
  /** Combien de fois la barre d'export et le panneau des ventes ont lu. */
  readonly reads: { ledger: number; retail: number };
  readonly navigate: ReturnType<typeof vi.spyOn>;
  readonly settle: () => Promise<void>;
  readonly click: (label: string) => Promise<void>;
}

/** `answers[i]` répond au i-ème mois demandé ; une `Error` le fait échouer. */
async function render(
  answers: readonly (readonly InvoiceRecapRowView[] | Error)[],
  params: Record<string, string> = {},
  permissions: readonly StaffPermission[] = ['b2b_accounting:read', 'company_finance:read'],
): Promise<Harness> {
  const asked: string[] = [];
  const archives: { month: string; ids: readonly string[] }[] = [];
  const declared: { invoiceId: string; state: string }[] = [];
  const reads = { ledger: 0, retail: 0 };
  TestBed.configureTestingModule({
    imports: [RecapDesFacturesPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
      // La barre d'export comptable lit les entités : aucune ici.
      {
        provide: LedgerExportsService,
        useValue: {
          list: () => {
            reads.ledger += 1;
            return Promise.resolve({ entities: [], files: [] });
          },
        },
      },
      {
        provide: RetailSalesService,
        useValue: {
          state: () => {
            reads.retail += 1;
            return Promise.resolve({ entities: [], unrecorded: [] });
          },
        },
      },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(params) } },
      },
      {
        provide: IssuedInvoicesService,
        useValue: {
          recap: (month: string): Promise<InvoiceRecapView> => {
            const answer = answers[asked.length] ?? [];
            asked.push(month);
            return answer instanceof Error
              ? Promise.reject(answer)
              : Promise.resolve({
                  month,
                  rows: answer,
                  entities: [],
                  summary: SUMMARY,
                  netTtcCents: 0,
                  unpaidTtcCents: 0,
                });
          },
          recapArchive: (month: string, ids: readonly string[]) => {
            archives.push({ month, ids });
            return Promise.resolve(new Blob());
          },
          recordDownloads: () => Promise.resolve(),
          declarePayment: (invoiceId: string, { state }: { state: string }) => {
            declared.push({ invoiceId, state });
            return Promise.resolve();
          },
        },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(RecapDesFacturesPage);
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };
  await settle();
  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const click = async (label: string): Promise<void> => {
    const button = [...page().querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes(label),
    );
    if (button === undefined) throw new Error(`pas de bouton « ${label} »`);
    button.click();
    await settle();
  };
  const debug = (selector: string): DebugElement => fixture.debugElement.query(By.css(selector));
  return { page, debug, asked, archives, declared, reads, navigate, settle, click };
}

/** Un écran de téléphone : toute question de largeur répond oui. */
function phone(): void {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('RecapDesFacturesPage — au téléphone', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('des cartes groupées par jour, sans tableau, et les mêmes totaux', async () => {
    phone();
    const h = await render([RECENT]);

    expect(h.page().querySelector('fold-data-table')).toBeNull();
    expect(h.page().querySelectorAll('[data-card]')).toHaveLength(2);
    expect(h.page().querySelector('[data-recap-total="mobile"]')?.textContent).toContain(
      '2 pièces',
    );
  });

  /** Régression : replié, le bloc laissait Tab entrer dans ses boutons invisibles. */
  it('l’export replié sort du parcours du clavier', async () => {
    phone();
    const h = await render([RECENT]);
    const accounting = h.page().querySelector<HTMLElement>('.accounting');

    expect(accounting?.inert).toBe(true);
    h.debug('fold-disclosure').triggerEventHandler('openChange', true);
    await h.settle();
    expect(accounting?.inert).toBe(false);
  });

  it('« Impayées » filtre et s’écrit dans l’adresse', async () => {
    phone();
    const h = await render([RECENT]);
    await h.click('Impayées');

    expect(h.page().querySelectorAll('[data-card]')).toHaveLength(1);
    expect(h.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ etat: 'unpaid' }) as unknown,
      }),
    );
  });

  it('en mode sélection, toucher coche ; « Terminé » vide la sélection', async () => {
    phone();
    const h = await render([RECENT]);
    await h.click('Sélectionner');
    h.page().querySelector<HTMLButtonElement>('[data-card="a"]')?.click();
    await h.settle();

    expect(h.page().querySelector('[data-card="a"]')?.getAttribute('aria-checked')).toBe('true');
    expect(h.page().querySelector('app-recap-mobile-selection')?.textContent).toContain(
      '1 sélectionnée',
    );

    await h.click('Terminé');
    expect(h.page().querySelector('app-recap-mobile-selection')).toBeNull();
  });
});

describe('RecapDesFacturesPage', () => {
  it('b2b_accounting seul voit le récap, sans la barre d’export VE3 (route Finance seule)', async () => {
    const h = await render([RECENT], {}, ['b2b_accounting:read']);

    expect(h.asked).toHaveLength(1);
    expect(h.page().querySelector('[data-ledger-export]')).toBeNull();
  });

  it('avec company_finance:read, la barre d’export VE3 s’offre', async () => {
    const h = await render([RECENT]);

    expect(h.page().querySelector('[data-ledger-export]')).not.toBeNull();
  });

  it('company_finance seul : le panneau des ventes aux particuliers se tait, sans appel', async () => {
    const h = await render([RECENT], {}, ['company_finance:read']);

    expect(h.page().querySelector('app-retail-sales-panel')).toBeNull();
    expect(h.reads.retail).toBe(0);
  });

  it('une vente reprise relit la barre d’export, un fichier généré relit le panneau', async () => {
    const h = await render([RECENT]);
    expect(h.reads).toEqual({ ledger: 1, retail: 1 });

    h.debug('app-retail-sales-panel').triggerEventHandler('changed');
    h.debug('app-ledger-export-bar').triggerEventHandler('generated');
    await h.settle();

    expect(h.reads).toEqual({ ledger: 2, retail: 2 });
  });

  /**
   * Régression : le 16 décembre 2026, l'écran disait « novembre 2026 » au-dessus
   * de factures de décembre. Le mois affiché est celui qui a été demandé.
   */
  it('le mois affiché est le mois lu, à l’ouverture comme après « Mois précédent »', async () => {
    const h = await render([RECENT, OLDER]);
    const shown = (): string => h.page().querySelector('[data-recap-month]')?.textContent ?? '';
    expect(shown()).toBe(periodLabel(h.asked[0] ?? ''));

    h.page().querySelector<HTMLButtonElement>('[aria-label="Mois précédent"]')?.click();
    await h.settle();

    expect(h.asked).toHaveLength(2);
    expect(h.asked[1]).not.toBe(h.asked[0]);
    expect(shown()).toBe(periodLabel(h.asked[1] ?? ''));
    expect(h.page().textContent).toContain('FA-c');
    expect(h.page().textContent).not.toContain('FA-a');
  });

  it('les chiffres du mois ignorent les filtres, et se taisent sur « Tous les mois »', async () => {
    const h = await render([RECENT, RECENT], { client: 'introuvable' });
    expect(h.page().querySelector('[data-recap-summary]')?.textContent).toMatch(/240,00/);
    expect(h.page().textContent).toContain('Aucune facture avec ces filtres.');

    await h.click('Tous les mois');

    expect(h.page().querySelector('[data-recap-summary]')).toBeNull();
    expect(h.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ mois: 'tous' }) as unknown,
      }),
    );
  });

  it('lit le mois en cours, puis le précédent à « Charger plus », la plus récente en haut', async () => {
    const h = await render([RECENT, OLDER], ALL);
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toMatch(/^\d{4}-\d{2}$/);

    await h.click('Charger plus');

    expect(h.asked).toHaveLength(2);
    const text = h.page().textContent ?? '';
    expect(text.indexOf('FA-b')).toBeLessThan(text.indexOf('FA-a'));
    expect(text.indexOf('FA-a')).toBeLessThan(text.indexOf('FA-c'));
    expect(text).toContain('3 pièces');
  });

  /** Régression : le 1er du mois, « Tous les mois » s'arrêtait sur un mois en cours vide. */
  it('« Tous les mois » remonte seul jusqu’au premier mois qui porte une pièce', async () => {
    const h = await render([[], [], OLDER], ALL);

    expect(h.asked).toHaveLength(3);
    expect(h.page().textContent).toContain('FA-c');
  });

  it('la ligne de total dit les pièces affichées et leur net : factures − avoirs', async () => {
    const h = await render([RECENT, OLDER], ALL);
    await h.click('Charger plus');

    const foot = h.page().querySelector('tfoot');
    expect(foot?.querySelector('[data-recap-total="pieces"]')?.textContent).toBe('3 pièces');
    expect(foot?.querySelector('[data-recap-total="net"]')?.textContent).toMatch(/220,00/);
  });

  it('« Déclarer impayée » n’est plus sur les lignes : un menu « ⋯ » par pièce', async () => {
    const h = await render([RECENT]);
    const table = h.page().querySelector('fold-data-table tbody');

    expect(table?.querySelectorAll('[data-row-menu]')).toHaveLength(2);
    expect(
      [...(table?.querySelectorAll('button') ?? [])].map((b) => b.textContent.trim()),
    ).not.toContain('Déclarer impayée');
  });

  /** Régression : le panneau fermé, le focus tombait en haut de la page. */
  it('une entrée du menu rend le focus à son bouton « ⋯ » avant d’agir', async () => {
    const h = await render([RECENT]);
    document.body.append(h.page());
    let active: Element | null = null;
    const menu = h.debug('app-recap-row-menu').componentInstance as RecapRowMenu;
    menu.history.subscribe(() => {
      active = document.activeElement;
    });
    const menus = h.page().querySelectorAll('app-recap-row-menu');
    const first = menus[0];
    [...(first?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
      .find((item) => item.textContent.includes('historique'))
      ?.click();

    expect(active).toBe(first?.querySelector('[data-row-menu]'));
    h.page().remove();
  });

  it('dit aux lecteurs d’écran ce qu’un filtre laisse', async () => {
    const h = await render([RECENT]);
    const status = (): string =>
      h.page().querySelector('[data-recap-status]')?.textContent.trim() ?? '';
    expect(status()).toContain('2 pièces');

    h.debug('app-recap-filter-bar').triggerEventHandler('filtersChange', {
      ...NO_FILTERS,
      client: 'introuvable',
    });
    await h.settle();
    expect(status()).toBe('Aucune facture avec ces filtres.');
  });

  it('retirer une déclaration : l’appel, la relecture, et l’état relu', async () => {
    const declared = row({
      invoiceId: 'u',
      settlement: 'unpaid',
      unpaidReason: 'declared',
      declarations: [{ state: 'unpaid', byName: null, at: '2026-10-21T08:00:00.000Z' }],
    });
    const h = await render(
      [[declared], [{ ...declared, settlement: 'paid', unpaidReason: null }]],
      {},
      ['b2b_accounting:read', 'b2b_accounting:write'],
    );
    expect(h.page().querySelector('tbody')?.textContent).toContain('Impayée');

    h.debug('app-recap-row-menu').triggerEventHandler('settle', 'withdrawn');
    await h.settle();

    expect(h.declared).toEqual([{ invoiceId: 'u', state: 'withdrawn' }]);
    expect(h.asked).toHaveLength(2);
    expect(h.page().querySelector('tbody')?.textContent).toContain('Payée');
  });

  it('un mois en échec : alerte, les lignes restent, « Réessayer » relit ce mois', async () => {
    const h = await render([RECENT, new Error('panne'), OLDER], ALL);
    await h.click('Charger plus');

    expect(h.page().querySelector('fold-callout')).not.toBeNull();
    expect(h.page().textContent).toContain('FA-a');

    await h.click('Réessayer');

    expect(h.asked[2]).toBe(h.asked[1]);
    expect(h.page().textContent).toContain('FA-c');
    expect(h.page().querySelector('fold-callout')).toBeNull();
  });

  it('lit les filtres dans l’adresse, et y écrit chaque changement', async () => {
    const h = await render([RECENT], { etat: 'unpaid', client: 'bistrot' });
    let text = h.page().textContent ?? '';
    expect(text).toContain('FA-a');
    expect(text).not.toContain('FA-b');
    expect(h.page().querySelector('[data-recap-total="pieces"]')?.textContent).toContain('1 pièce');

    const input = [...h.page().querySelectorAll('fold-input input')][0] as HTMLInputElement;
    input.value = 'café';
    input.dispatchEvent(new Event('input'));
    await h.settle();

    expect(h.navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({
        queryParams: expect.objectContaining({ client: 'café', etat: 'unpaid' }) as unknown,
      }),
    );
    text = h.page().textContent ?? '';
    expect(text).not.toContain('FA-a');
  });

  it('le moyen « Avoir » se lit sur le genre de la pièce', async () => {
    const h = await render([RECENT, OLDER], { ...ALL, moyen: 'credit_note' });
    await h.click('Charger plus');
    const text = h.page().textContent ?? '';

    expect(text).toContain('FA-c');
    expect(text).not.toContain('FA-a');
  });

  it('un « Du » plus ancien que le mois chargé charge les mois qui manquent, puis s’arrête', async () => {
    const h = await render([RECENT, OLDER, [], [], []], { du: '2000-01-01' });
    // Borne des mois vides : la liste ne remonte pas jusqu'à l'an 2000.
    expect(h.asked.length).toBeGreaterThan(2);
    expect(h.asked.length).toBeLessThanOrEqual(26);
    expect(h.page().textContent).toContain('Plus de pièce avant');
  });

  it('télécharge par l’icône seule, qui dit la pièce et son dernier téléchargement', async () => {
    const downloaded = row({
      invoiceId: 'd',
      downloads: [{ byName: 'Léa Martin', at: '2026-10-21T08:00:00.000Z' }],
    });
    const h = await render([[row({ invoiceId: 'e' }), downloaded]]);

    const fresh = h.page().querySelector<HTMLButtonElement>('[data-download="e"]');
    const again = h.page().querySelector<HTMLButtonElement>('[data-download="d"]');
    expect(fresh?.textContent?.trim()).toBe('');
    expect(fresh?.getAttribute('aria-label')).toBe('Télécharger FA-e');
    expect(again?.getAttribute('aria-label')).toMatch(
      /^Télécharger FA-d — déjà téléchargée par Léa Martin le /u,
    );
  });

  it('changer un filtre vide la sélection ; « Effacer » ne paraît qu’avec un filtre', async () => {
    const h = await render([RECENT]);
    expect(h.page().textContent).not.toContain('Effacer');
    h.page().querySelector<HTMLInputElement>('input[aria-label="Tout sélectionner"]')?.click();
    await h.settle();
    expect(h.page().querySelector('[data-selection-summary]')).not.toBeNull();

    h.debug('app-recap-filter-bar').triggerEventHandler('filtersChange', {
      ...NO_FILTERS,
      state: 'unpaid',
    });
    await h.settle();
    expect(h.page().querySelector('[data-selection-summary]')).toBeNull();
    expect(h.page().textContent).not.toContain('FA-b');

    await h.click('Effacer');
    expect(h.page().textContent).toContain('FA-b');
    expect(h.page().textContent).not.toContain('Effacer');
  });

  it('zip : un appel par mois de la sélection, factures-AAMM.zip', async () => {
    // Le nom du fichier se lit sur le lien que `saveBlob` clique : le lanceur
    // de tests d'Angular refuse un `vi.mock` d'import relatif.
    const names: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:recap');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    const h = await render([RECENT, OLDER], ALL);
    await h.click('Charger plus');
    h.page().querySelector<HTMLInputElement>('input[aria-label="Tout sélectionner"]')?.click();
    await h.settle();
    const summary = h.page().querySelector('[data-selection-summary]')?.textContent ?? '';
    expect(summary).toContain('3 factures sélectionnées');
    expect(summary).toMatch(/220,00/);
    await h.click('Télécharger les PDF');

    expect(h.archives).toHaveLength(2);
    expect([...(h.archives[0]?.ids ?? [])].sort()).toEqual(['a', 'b']);
    expect(h.archives[1]?.ids).toEqual(['c']);
    expect(names).toContain(
      `factures-${h.asked[0]?.slice(2, 4) ?? ''}${h.asked[0]?.slice(5, 7) ?? ''}.zip`,
    );
    expect(names).toContain(
      `factures-${h.asked[1]?.slice(2, 4) ?? ''}${h.asked[1]?.slice(5, 7) ?? ''}.zip`,
    );
  });
});
