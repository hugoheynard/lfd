import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { InvoiceDossierView } from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CycleStatementService } from '../../../fiche-client/facturation/cycle-statement.service';
import { NotifyService } from '../../../notify.service';
import { DirectDebitBlocksService } from '../../direct-debit-blocks.service';
import { dossier } from '../../__tests__/invoice-dossier-fixture';
import { InvoiceDossierService } from '../../invoice-dossier.service';
import { InvoiceDossierPage, stateOfFailure } from '../invoice-dossier-page';

/** Les clôtures d'octobre et de septembre 2026 — identités des périodes, jamais comparées à l'horloge. */
const OCTOBER = '2026-10-31T23:00:00.000Z';
const SEPTEMBER = '2026-09-30T22:00:00.000Z';

/** Les semaines d'un payeur hebdomadaire — ce que `/cycles?companyId=` lui rend. */
const WEEK = '2026-10-11T22:00:00.000Z';
const WEEKS = {
  cycles: [
    {
      periodClosesAt: WEEK,
      periodStartsAt: '',
      periodLabel: 'du 5 au 11 octobre 2026',
      inProgress: false,
    },
  ],
};

const CYCLES = {
  cycles: [
    {
      periodClosesAt: OCTOBER,
      periodStartsAt: '',
      periodLabel: 'du 1er au 31 octobre 2026',
      inProgress: true,
    },
    {
      periodClosesAt: SEPTEMBER,
      periodStartsAt: '',
      periodLabel: 'du 1er au 30 septembre 2026',
      inProgress: false,
    },
  ],
};

async function mount(
  answer: InvoiceDossierView | HttpErrorResponse,
  query: Record<string, string> = {},
): Promise<{
  readonly page: InvoiceDossierPage;
  readonly read: ReturnType<typeof vi.fn>;
  readonly cyclesOf: (string | undefined)[];
  readonly navigate: ReturnType<typeof vi.fn>;
}> {
  const navigate = vi.fn(async () => true);
  const cyclesOf: (string | undefined)[] = [];
  const read = vi.fn(async () => {
    if (answer instanceof HttpErrorResponse) {
      throw answer;
    }
    return answer;
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: InvoiceDossierService, useValue: { dossier: read, exportCsv: vi.fn() } },
      {
        provide: CycleStatementService,
        useValue: {
          cycles: async (companyId?: string) => {
            cyclesOf.push(companyId);
            return companyId === 'weekly' ? WEEKS : CYCLES;
          },
        },
      },
      {
        provide: DirectDebitBlocksService,
        useValue: {
          list: async () => [
            {
              companyId: 'c1',
              reference: 'C-1',
              raisonSociale: 'SARL Port',
              enseigne: '',
              block: null,
            },
          ],
        },
      },
      { provide: NotifyService, useValue: { error: () => undefined } },
      { provide: Router, useValue: { navigate } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
      },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new InvoiceDossierPage());
  await TestBed.runInInjectionContext(() => page['loadChoices']());
  return { page, read, cyclesOf, navigate };
}

function httpError(status: number, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code: 'x', message } });
}

describe("l'écran du dossier de facturation", () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('attend une société, et propose le cycle le plus récent', async () => {
    const { page, read } = await mount(dossier());

    expect(page['state']()).toBe('idle');
    expect(page['period']()).toBe(OCTOBER);
    expect(page['cycleChoices']()[0]?.label).toBe('du 1er au 31 octobre 2026 — en cours, non clos');
    // Sans enseigne, la raison sociale nomme la société.
    expect(page['companyChoices']()[0]?.label).toBe('SARL Port — C-1');
    expect(read).not.toHaveBeenCalled();
  });

  it('calcule le dossier de la société choisie, pour le cycle choisi', async () => {
    const { page, read } = await mount(dossier());

    page['onCompany']('c1');
    await vi.waitFor(() => expect(page['state']()).toBe('ready'));
    page['onPeriod'](SEPTEMBER);
    await vi.waitFor(() => expect(read).toHaveBeenLastCalledWith('c1', SEPTEMBER));
    expect(page['dossier']()?.companyName).toBe('Café du Port');
  });

  it("écrit la société et la période dans l'adresse, et les y relit au rechargement", async () => {
    const first = await mount(dossier());
    first.page['onCompany']('c1');
    await vi.waitFor(() => expect(first.page['state']()).toBe('ready'));
    first.page['onPeriod'](SEPTEMBER);
    await vi.waitFor(() =>
      expect(first.navigate).toHaveBeenLastCalledWith(
        [],
        expect.objectContaining({
          queryParams: { societe: 'c1', periode: SEPTEMBER },
          replaceUrl: true,
        }),
      ),
    );

    TestBed.resetTestingModule();
    const reloaded = await mount(dossier(), { societe: 'c1', periode: SEPTEMBER });
    expect(reloaded.page['companyId']()).toBe('c1');
    expect(reloaded.page['period']()).toBe(SEPTEMBER);
    expect(reloaded.read).toHaveBeenLastCalledWith('c1', SEPTEMBER);
  });

  it('le payeur choisi apporte SES périodes, et la période suit (M4b)', async () => {
    const { page, read, cyclesOf } = await mount(dossier());

    page['onCompany']('weekly');
    await vi.waitFor(() => expect(read).toHaveBeenLastCalledWith('weekly', WEEK));
    expect(cyclesOf.at(0)).toBeUndefined();
    expect(cyclesOf.at(-1)).toBe('weekly');
    expect(page['cycleChoices']().map((choice) => choice.label)).toEqual([
      'du 5 au 11 octobre 2026',
    ]);
  });

  it('affiche tel quel le message du 409, qui nomme le bon', async () => {
    const message = 'Le bon CMD-7 porte une surtaxe sans taux de TVA.';
    const { page } = await mount(httpError(409, message));

    page['onCompany']('c1');
    await vi.waitFor(() => expect(page['state']()).toBe('conflict'));
    expect(page['conflict']()).toBe(message);
    expect(page['dossier']()).toBeNull();
  });

  it('montre chaque facture du cycle sous son nom ; une seule reste sans nom', async () => {
    const whole = dossier();
    const bill = {
      number: null,
      commitmentNumber: null,
      orderReferences: ['CMD-1'],
      invoice: whole.invoice,
      ordersTotalCents: 391,
      differenceCents: -1,
      gaps: whole.gaps,
      inconsistentOrders: [],
    };
    const separateOrder = { orderId: 'o2', orderNumber: 'CMD-2' };
    const several = dossier({
      invoices: [
        { ...bill, key: 'a' },
        { ...bill, key: 'b', orderReferences: ['CMD-2'], separateOrder },
      ],
      invoicesTotalCents: 780,
    });
    const rendered = async (view: InvoiceDossierView): Promise<HTMLElement> => {
      TestBed.resetTestingModule();
      await mount(view, { societe: 'c1', periode: OCTOBER });
      const fixture = TestBed.createComponent(InvoiceDossierPage);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('app-dossier-gaps')).not.toBeNull();
      });
      return fixture.nativeElement as HTMLElement;
    };

    const two = await rendered(several);
    expect(two.querySelector('[data-dossier-several-invoices]')?.textContent).toContain('7,80');
    const titles = [...two.querySelectorAll('[data-dossier-bill]')].map((el) => el.textContent);
    expect(titles[0]).toContain('Facture à venir — habituelle (1 bon)');
    expect(titles[1]).toContain('Facture à venir — à part : CMD-2 (1 bon)');
    const ids = [...two.querySelectorAll('[id^="dossier-invoice-"]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);

    const one = await rendered(dossier({ invoices: [{ ...bill, key: 'a' }] }));
    expect(one.querySelectorAll('app-dossier-invoice')).toHaveLength(1);
    expect(one.querySelector('[data-dossier-several-invoices]')).toBeNull();
    expect(one.querySelector('app-dossier-invoice')?.textContent).toContain('La facture');
  });

  it('range 404, 409 et le reste dans trois états distincts', () => {
    expect(stateOfFailure(httpError(404, 'introuvable'))).toBe('not-found');
    expect(stateOfFailure(httpError(409, 'bon'))).toBe('conflict');
    expect(stateOfFailure(httpError(500, 'panne'))).toBe('error');
    expect(stateOfFailure(new Error('réseau'))).toBe('error');
  });
});
