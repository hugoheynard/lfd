import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { InvoiceCardLinkView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { InvoiceCardLinkService } from '../../invoice-card-link.service';
import { cardLinkStanding, InvoiceCardLinkCard } from './invoice-card-link-card';

/**
 * Ce que ces cas tiennent (plan `plan-facture-payee-par-lien.md`, § 5.3) : le
 * lien vivant se copie et se révoque avec un motif, un lien révoqué se rouvre,
 * le trop-perçu se rembourse une fois par intention, un refus reste à l'écran
 * avec les mots du serveur, et une facture qui ne se paie pas par carte ne
 * montre rien.
 */
function link(over: Partial<InvoiceCardLinkView> = {}): InvoiceCardLinkView {
  return {
    cardToPay: true,
    settledOn: null,
    url: 'https://pay.example/l/abc',
    overpaidCents: 0,
    ...over,
  };
}

interface Wire {
  view: InvoiceCardLinkView;
  after: InvoiceCardLinkView | null;
  refuse: unknown;
  canWrite: boolean;
  readonly revoked: { id: string; reason: string }[];
  readonly reopened: string[];
  readonly refunds: { id: string; key: string }[];
  readonly said: string[];
}

let wire: Wire;

beforeEach(() => {
  wire = {
    view: link(),
    after: null,
    refuse: null,
    canWrite: true,
    revoked: [],
    reopened: [],
    refunds: [],
    said: [],
  };
});

async function settle(fixture: ComponentFixture<InvoiceCardLinkCard>): Promise<void> {
  fixture.detectChanges();
  // Les gestes enchaînent des promesses que `whenStable` ne suit pas.
  for (let turn = 0; turn < 5; turn++) {
    await new Promise((resolve) => setTimeout(resolve));
  }
  await fixture.whenStable();
  fixture.detectChanges();
}

async function boot(): Promise<ComponentFixture<InvoiceCardLinkCard>> {
  TestBed.resetTestingModule();
  const gesture = (): Promise<void> => {
    if (wire.refuse !== null) {
      return Promise.reject(wire.refuse);
    }
    if (wire.after !== null) {
      wire.view = wire.after;
    }
    return Promise.resolve();
  };
  TestBed.configureTestingModule({
    imports: [InvoiceCardLinkCard],
    providers: [
      {
        provide: InvoiceCardLinkService,
        useValue: {
          read: () => Promise.resolve(wire.view),
          revoke: (id: string, reason: string) => {
            wire.revoked.push({ id, reason });
            return gesture();
          },
          reopen: (id: string) => {
            wire.reopened.push(id);
            return gesture();
          },
          refundOverpayment: (id: string, key: string) => {
            wire.refunds.push({ id, key });
            return gesture();
          },
        },
      },
      { provide: NotifyService, useValue: { success: (m: string) => wire.said.push(m) } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: string) => wire.canWrite && p === 'b2b_accounting:write' },
      },
    ],
  });
  const fixture = TestBed.createComponent(InvoiceCardLinkCard);
  fixture.componentRef.setInput('invoiceId', 'inv_1');
  await settle(fixture);
  return fixture;
}

const text = (fixture: ComponentFixture<InvoiceCardLinkCard>): string =>
  (fixture.nativeElement as HTMLElement).textContent ?? '';

const query = (fixture: ComponentFixture<InvoiceCardLinkCard>, selector: string): Element | null =>
  (fixture.nativeElement as HTMLElement).querySelector(selector);

function confirmOf(fixture: ComponentFixture<InvoiceCardLinkCard>, selector: string) {
  const confirm = fixture.debugElement
    .queryAll(By.directive(FoldInlineConfirmComponent))
    .find((el) => (el.nativeElement as HTMLElement).querySelector(selector) !== null);
  if (confirm === undefined) {
    throw new Error(`aucune confirmation autour de ${selector}`);
  }
  return confirm.componentInstance as FoldInlineConfirmComponent;
}

function typeReason(fixture: ComponentFixture<InvoiceCardLinkCard>, value: string): void {
  const area = query(fixture, '[data-card-link-reason] textarea') as HTMLTextAreaElement;
  area.value = value;
  area.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

describe('cardLinkStanding', () => {
  it('lit vivant, réglé, révoqué', () => {
    expect(cardLinkStanding(link())).toBe('live');
    expect(cardLinkStanding(link({ url: null }))).toBe('revoked');
    expect(cardLinkStanding(link({ url: null, settledOn: '2026-12-10' }))).toBe('settled');
  });
});

describe('InvoiceCardLinkCard', () => {
  it('ne montre rien pour une facture qui ne se paie pas par carte', async () => {
    wire.view = link({ cardToPay: false, url: null });
    const fixture = await boot();
    expect(query(fixture, '[data-card-link]')).toBeNull();
  });

  it('montre l’adresse du lien vivant', async () => {
    const fixture = await boot();
    expect(query(fixture, '[data-card-link-url]')?.textContent).toContain(
      'https://pay.example/l/abc',
    );
  });

  it('ne révoque pas sans motif, puis révoque avec le motif saisi', async () => {
    wire.after = link({ url: null });
    const fixture = await boot();
    const button = query(fixture, '[data-card-link-revoke]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    typeReason(fixture, '  Client injoignable  ');
    expect(button.disabled).toBe(false);
    confirmOf(fixture, '[data-card-link-revoke]').confirmed.emit('');
    await settle(fixture);

    expect(wire.revoked).toEqual([{ id: 'inv_1', reason: 'Client injoignable' }]);
    expect(wire.said).toEqual(['Lien révoqué.']);
    expect(query(fixture, '[data-card-link-reopen]')).not.toBeNull();
  });

  it('rouvre un lien révoqué', async () => {
    wire.view = link({ url: null });
    wire.after = link();
    const fixture = await boot();
    (query(fixture, '[data-card-link-reopen]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(wire.reopened).toEqual(['inv_1']);
    expect(query(fixture, '[data-card-link-url]')).not.toBeNull();
  });

  it('garde le refus du serveur à l’écran', async () => {
    wire.view = link({ url: null });
    wire.refuse = new HttpErrorResponse({
      status: 409,
      error: { message: 'La facture est réglée : son lien ne se rouvre pas.' },
    });
    const fixture = await boot();
    (query(fixture, '[data-card-link-reopen]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(text(fixture)).toContain('La facture est réglée : son lien ne se rouvre pas.');
    expect(wire.said).toEqual([]);
  });

  it('propose le remboursement du trop-perçu, et garde sa clé après un échec', async () => {
    wire.view = link({ url: null, settledOn: '2026-12-10', overpaidCents: 1_250 });
    wire.refuse = new HttpErrorResponse({ status: 503 });
    const fixture = await boot();
    expect(text(fixture)).toMatch(/12,50/);

    confirmOf(fixture, '[data-card-link-refund]').confirmed.emit('');
    await settle(fixture);
    wire.refuse = null;
    wire.after = link({ url: null, settledOn: '2026-12-10', overpaidCents: 0 });
    confirmOf(fixture, '[data-card-link-refund]').confirmed.emit('');
    await settle(fixture);

    expect(wire.refunds).toHaveLength(2);
    expect(wire.refunds[0]?.key).toBe(wire.refunds[1]?.key);
    expect(query(fixture, '[data-card-link-overpaid]')).toBeNull();
  });

  it('sans droit d’écriture, montre le lien sans geste', async () => {
    wire.canWrite = false;
    const fixture = await boot();
    expect(query(fixture, '[data-card-link-url]')).not.toBeNull();
    expect(query(fixture, '[data-card-link-revoke]')).toBeNull();
  });
});
