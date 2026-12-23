import type { DebugElement } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import type {
  InvoiceRecapRowView,
  InvoiceRecapView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { IssuedInvoicesService } from '../issued-invoices.service';
import { LedgerExportsService } from '../ledger-exports.service';
import { RetailSalesService } from '../retail-sales.service';
import { RecapDesFacturesPage } from './recap-des-factures-page';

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

interface Harness {
  readonly page: () => HTMLElement;
  readonly debug: (selector: string) => DebugElement;
  readonly asked: string[];
  readonly archives: { month: string; ids: readonly string[] }[];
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
              : Promise.resolve({ month, rows: answer, netTtcCents: 0, unpaidTtcCents: 0 });
          },
          recapArchive: (month: string, ids: readonly string[]) => {
            archives.push({ month, ids });
            return Promise.resolve(new Blob());
          },
          recordDownloads: () => Promise.resolve(),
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
  return { page, debug, asked, archives, reads, navigate, settle, click };
}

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

  it('lit le mois en cours, puis le précédent à « Charger plus », la plus récente en haut', async () => {
    const h = await render([RECENT, OLDER]);
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0]).toMatch(/^\d{4}-\d{2}$/);

    await h.click('Charger plus');

    expect(h.asked).toHaveLength(2);
    const text = h.page().textContent ?? '';
    expect(text.indexOf('FA-b')).toBeLessThan(text.indexOf('FA-a'));
    expect(text.indexOf('FA-a')).toBeLessThan(text.indexOf('FA-c'));
    expect(text).toContain('3 pièces');
  });

  it('dit les totaux des pièces affichées : net = factures − avoirs, impayé', async () => {
    const h = await render([RECENT, OLDER]);
    await h.click('Charger plus');

    const text = h.page().textContent ?? '';
    expect(text).toContain('3 pièces');
    expect(text).toMatch(/Net TTC : 220,00/);
    expect(text).toMatch(/Impayé : 120,00/);
  });

  it('carte acquittée : « Payée », pas de « Déclarer impayée », l’ancien geste reste lu', async () => {
    const h = await render([[RECENT[1] ?? row({ invoiceId: 'z' })]]);
    const text = h.page().textContent ?? '';

    expect(text).toContain('Payée');
    expect(text).not.toContain('Déclarer impayée');
    expect(text).toContain('Déclarée impayée par Léa Martin');
  });

  it('un mois en échec : alerte, les lignes restent, « Réessayer » relit ce mois', async () => {
    const h = await render([RECENT, new Error('panne'), OLDER]);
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
    expect(text).toContain('1 pièce ·');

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
    const h = await render([RECENT, OLDER], { moyen: 'credit_note' });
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
    const h = await render([RECENT, OLDER]);
    await h.click('Charger plus');
    for (const box of h.page().querySelectorAll<HTMLInputElement>('fold-checkbox input')) {
      box.click();
    }
    await h.settle();
    await h.click('Télécharger la sélection');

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
