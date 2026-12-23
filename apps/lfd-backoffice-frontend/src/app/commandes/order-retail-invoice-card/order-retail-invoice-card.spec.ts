import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type {
  EstablishedRetailInvoiceView,
  RetailInvoiceDeskView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldCalloutComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { IssuedInvoicesService } from '../../comptabilite/issued-invoices.service';
import { NotifyService } from '../../notify.service';
import { PdfPrinter } from '../../shared/print-pdf/pdf-printer';
import { OrderMailsStore } from '../order-mails.store';
import { RetailInvoiceDialog } from '../retail-invoice-dialog/retail-invoice-dialog';
import { RetailInvoiceService } from '../retail-invoice.service';
import { OrderRetailInvoiceCard } from './order-retail-invoice-card';

const PREFILL = { name: 'Jeanne', addressLines: [], countryCode: null, email: null };
const ISSUABLE: RetailInvoiceDeskView = {
  orderId: 'ord_1',
  orderNumber: 'ORD-1042',
  refusal: null,
  prefill: PREFILL,
  invoice: null,
};
/** Des dates seulement affichées : aucune n'est comparée à l'horloge. */
const INVOICE: EstablishedRetailInvoiceView = {
  invoiceId: 'inv_1',
  number: 'FA-LFC-2026-000042',
  issuedOn: '2026-12-22',
  buyerName: 'Jeanne Martin',
  totalTtcCents: 2_100,
  creditedTtcCents: 0,
  documentAvailable: true,
  notice: { state: 'held', sentAt: null, recipients: ['jeanne@martin.test'] },
};
const issued = (patch: Partial<EstablishedRetailInvoiceView> = {}): RetailInvoiceDeskView => ({
  ...ISSUABLE,
  refusal: 'La commande ORD-1042 a déjà sa facture.',
  prefill: null,
  invoice: { ...INVOICE, ...patch },
});
const refused = (refusal: string): RetailInvoiceDeskView => ({
  ...ISSUABLE,
  refusal,
  prefill: null,
});

const WRITER: readonly StaffPermission[] = ['b2b_accounting:read', 'b2b_accounting:write'];
const READER: readonly StaffPermission[] = ['b2b_accounting:read'];
const PDF = new Blob(['%PDF-1.3'], { type: 'application/pdf' });

async function mount(
  view: RetailInvoiceDeskView,
  {
    receiptAvailable = true,
    permissions = WRITER,
    dialogResult,
  }: {
    receiptAvailable?: boolean | null;
    permissions?: readonly StaffPermission[];
    dialogResult?: boolean;
  } = {},
) {
  const desk = vi.fn((_id: string) => Promise.resolve(view));
  const sendNotice = vi.fn((_id: string, _key: string) => Promise.resolve());
  const recordPastSale = vi.fn((_id: string, _key: string) => Promise.resolve());
  const ofOrder = vi.fn(() => Promise.resolve({ invoices: [] }));
  const document = vi.fn(() => Promise.resolve(PDF));
  const reloadMails = vi.fn(() => Promise.resolve());
  const open = vi.fn(() => ({ closed: Promise.resolve(dialogResult) }));
  const printer = { download: vi.fn(), print: vi.fn() };
  const notify = { success: vi.fn(), error: vi.fn() };
  const changed = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: RetailInvoiceService, useValue: { desk, sendNotice, recordPastSale } },
      { provide: IssuedInvoicesService, useValue: { ofOrder, document } },
      { provide: OrderMailsStore, useValue: { reload: reloadMails } },
      { provide: FoldPanelHostService, useValue: { open } },
      { provide: PdfPrinter, useValue: printer },
      { provide: NotifyService, useValue: notify },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => permissions.includes(permission) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderRetailInvoiceCard);
  fixture.componentRef.setInput(
    'order',
    receiptAvailable === null ? { id: 'ord_1' } : { id: 'ord_1', receiptAvailable },
  );
  fixture.componentInstance.changed.subscribe(changed);
  await settle(fixture);
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    desk,
    sendNotice,
    recordPastSale,
    ofOrder,
    reloadMails,
    open,
    printer,
    notify,
    changed,
  };
}

async function settle(fixture: ComponentFixture<OrderRetailInvoiceCard>): Promise<void> {
  for (let pass = 0; pass < 3; pass += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  }
}

/** Le ton de l'encadré qui porte le refus. */
function tone(fixture: ComponentFixture<OrderRetailInvoiceCard>): string {
  const callout: unknown = fixture.debugElement.query(
    By.directive(FoldCalloutComponent),
  ).componentInstance;
  if (!(callout instanceof FoldCalloutComponent)) throw new Error('pas d’encadré');
  return callout.variant();
}

const text = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

async function click(
  { fixture, el }: Pick<Awaited<ReturnType<typeof mount>>, 'fixture' | 'el'>,
  label: string,
): Promise<void> {
  const button = [...el.querySelectorAll('button')].find((each) =>
    (each.textContent ?? '').includes(label),
  );
  if (button === undefined) throw new Error(`pas de bouton « ${label} »`);
  button.click();
  await settle(fixture);
}

describe('OrderRetailInvoiceCard', () => {
  it('la commande d’un pro : rien à l’écran, aucun appel', async () => {
    const world = await mount(ISSUABLE, { receiptAvailable: null });
    expect(text(world.el)).toBe('');
    expect(world.desk).not.toHaveBeenCalled();
  });

  it('sans b2b_accounting:read : rien à l’écran, aucun appel', async () => {
    const world = await mount(ISSUABLE, { permissions: [] });
    expect(text(world.el)).toBe('');
    expect(world.desk).not.toHaveBeenCalled();
  });

  it('établissable : ouvre le formulaire prérempli, puis fait relire la fiche', async () => {
    const world = await mount(ISSUABLE, { dialogResult: true });
    await click(world, 'Établir la facture');
    expect(world.open).toHaveBeenCalledWith(RetailInvoiceDialog, {
      data: { orderId: 'ord_1', orderNumber: 'ORD-1042', prefill: PREFILL },
    });
    expect(world.changed).toHaveBeenCalledTimes(1);
  });

  it('formulaire fermé sans émission : la ligne se relit, pas la fiche', async () => {
    const world = await mount(ISSUABLE);
    await click(world, 'Établir la facture');
    expect(world.changed).not.toHaveBeenCalled();
    expect(world.desk).toHaveBeenCalledTimes(2);
  });

  it('établissable sans droit d’écriture : le droit qu’il faut, sans bouton', async () => {
    const { el } = await mount(ISSUABLE, { permissions: READER });
    expect(el.querySelector('button')).toBeNull();
    expect(text(el)).toContain('Établir la facture demande le droit d’écriture sur Comptabilité.');
  });

  it('refus : la phrase telle quelle, sans bouton', async () => {
    const { el } = await mount(refused('La vente est entièrement remboursée.'));
    const callout = el.querySelector('[data-retail-invoice-refusal]');
    expect(callout?.textContent).toContain('La vente est entièrement remboursée.');
    expect(el.querySelector('button')).toBeNull();
  });

  it('vente pas encore enregistrée : la même phrase, sur un ton neutre', async () => {
    const waiting = refused('La vente s’enregistrera à la remise.');
    const { fixture, el } = await mount(waiting, { receiptAvailable: false });
    expect(text(el)).toContain('La vente s’enregistrera à la remise.');
    expect(tone(fixture)).toBe('info');
    TestBed.resetTestingModule();
    const other = await mount(waiting);
    expect(tone(other.fixture)).toBe('warning');
  });

  it('émise : numéro, date, nom, total, et son PDF', async () => {
    const world = await mount(issued());
    expect(text(world.el)).toContain('FA-LFC-2026-000042');
    expect(text(world.el)).toMatch(/22 déc\. 2026 · Jeanne Martin · 21,00/u);
    expect(text(world.el)).not.toContain('avoirs');
    expect(world.ofOrder).not.toHaveBeenCalled();
    await click(world, 'Télécharger');
    expect(world.printer.download).toHaveBeenCalledWith(PDF, 'FA-LFC-2026-000042.pdf');
  });

  it('avec des avoirs : leur total, et leurs pièces', async () => {
    const { el, ofOrder } = await mount(issued({ creditedTtcCents: 400 }));
    expect(text(el)).toMatch(/avoirs : 4,00/u);
    expect(ofOrder).toHaveBeenCalledWith('ord_1');
  });

  it('PDF pas prêt : le dit, et « Actualiser » relit', async () => {
    const world = await mount(issued({ documentAvailable: false }));
    expect(text(world.el)).toContain('Le PDF se prépare.');
    expect(world.el.querySelector('[data-doc-download]')).toBeNull();
    world.desk.mockResolvedValueOnce(issued());
    await click(world, 'Actualiser');
    expect(world.el.querySelector('[data-doc-download]')).not.toBeNull();
  });

  it('« Envoyer » montre l’adresse, se confirme, puis fait relire la fiche et ses e-mails', async () => {
    const world = await mount(issued());
    expect(text(world.el)).toContain('Pas encore envoyée. Adresse : jeanne@martin.test.');
    await click(world, 'Envoyer');
    expect(world.sendNotice).not.toHaveBeenCalled();
    expect(text(world.el)).toContain('La facture partira à jeanne@martin.test.');
    await click(world, 'Envoyer la facture');
    expect(world.sendNotice).toHaveBeenCalledWith('ord_1', expect.any(String));
    expect(world.reloadMails).toHaveBeenCalledWith('ord_1');
    expect(world.changed).toHaveBeenCalledTimes(1);
  });

  it('envoi refusé : la phrase du serveur, et la même clé au réessai', async () => {
    const world = await mount(issued());
    world.sendNotice.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { message: 'La facture est déjà partie.' } }),
    );
    for (let attempt = 0; attempt < 2; attempt++) {
      await click(world, 'Envoyer');
      await click(world, 'Envoyer la facture');
    }
    expect(text(world.el)).toContain('La facture est déjà partie.');
    expect(world.sendNotice).toHaveBeenCalledTimes(2);
    expect(world.sendNotice.mock.calls[1]?.[1]).toBe(world.sendNotice.mock.calls[0]?.[1]);
    expect(world.changed).not.toHaveBeenCalled();
  });

  it('retenue sans droit d’écriture : le droit qu’il faut, sans « Envoyer »', async () => {
    const { el } = await mount(issued(), { permissions: READER });
    expect(el.querySelector('[data-retail-invoice-send]')).toBeNull();
    expect(text(el)).toContain('Envoyer la facture demande le droit d’écriture sur Comptabilité.');
  });

  it.each([
    [
      { state: 'sent', sentAt: '2026-12-22T09:05:00.000Z', recipients: ['jeanne@martin.test'] },
      'Envoyée par e-mail le 22 décembre 2026 à 10:05.',
    ],
    [{ state: 'pending', sentAt: null, recipients: [] }, 'L’e-mail est en cours d’envoi.'],
    [{ state: 'no_recipient', sentAt: null, recipients: [] }, 'Pas d’adresse e-mail'],
  ] as const)('hors « retenue », aucun envoi : %o', async (notice, said) => {
    const { el } = await mount(issued({ notice }));
    expect(text(el)).toContain(said);
    expect(el.querySelector('[data-retail-invoice-send]')).toBeNull();
  });

  describe('une commande d’avant la date de départ', () => {
    const PAST: RetailInvoiceDeskView = {
      ...refused('Sa vente n’est pas enregistrée.'),
      pastSale: { refusal: null, entryDay: '2026-11-14' },
    };

    it('« Enregistrer cette vente » se confirme, avec le jour de l’écriture, puis relit', async () => {
      const world = await mount(PAST, { receiptAvailable: false });
      expect(text(world.el)).toContain('Commande d’avant la date de départ');
      await click(world, 'Enregistrer cette vente');
      expect(world.recordPastSale).not.toHaveBeenCalled();
      expect(text(world.el)).toMatch(/prochain export comptable, au 14 nov\. 2026/u);
      expect(text(world.el)).toContain('ne s’annule pas');

      world.desk.mockResolvedValueOnce(ISSUABLE);
      await click(world, 'Enregistrer la vente');
      expect(world.recordPastSale).toHaveBeenCalledWith('ord_1', expect.any(String));
      expect(world.changed).toHaveBeenCalledTimes(1);
      expect(world.el.querySelector('[data-retail-invoice="issuable"]')).not.toBeNull();
    });

    it('refusée : la phrase du serveur, la même clé au réessai, rien n’est relu', async () => {
      const world = await mount(PAST, { receiptAvailable: false });
      world.recordPastSale.mockRejectedValue(
        new HttpErrorResponse({ status: 409, error: { message: 'Remboursement en cours.' } }),
      );
      for (let attempt = 0; attempt < 2; attempt++) {
        await click(world, 'Enregistrer cette vente');
        await click(world, 'Enregistrer la vente');
      }
      expect(text(world.el)).toContain('Remboursement en cours.');
      expect(world.recordPastSale.mock.calls[1]?.[1]).toBe(world.recordPastSale.mock.calls[0]?.[1]);
      expect(world.changed).not.toHaveBeenCalled();
    });

    it('sans droit d’écriture : le droit qu’il faut, sans geste', async () => {
      const { el } = await mount(PAST, { receiptAvailable: false, permissions: READER });
      expect(el.querySelector('[data-past-sale-record]')).toBeNull();
      expect(text(el)).toContain('Enregistrer cette vente demande le droit d’écriture');
    });

    it('impossible à enregistrer : la raison de la facture, sans geste', async () => {
      const view = {
        ...refused('Sa vente n’est pas enregistrée.'),
        pastSale: { refusal: 'Pas payée en ligne.', entryDay: null },
      };
      const { el } = await mount(view, { receiptAvailable: false });
      expect(el.querySelector('[data-past-sale-record]')).toBeNull();
      expect(text(el)).toContain('Sa vente n’est pas enregistrée.');
    });
  });

  it('lecture en échec : la phrase du serveur, et « Réessayer »', async () => {
    const world = await mount(ISSUABLE);
    world.desk.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 404, error: { message: 'Commande introuvable.' } }),
    );
    world.fixture.componentRef.setInput('order', { id: 'ord_2', receiptAvailable: true });
    await settle(world.fixture);
    expect(text(world.el)).toContain('Commande introuvable.');
    await click(world, 'Réessayer');
    expect(world.el.querySelector('[data-retail-invoice="issuable"]')).not.toBeNull();
  });
});
