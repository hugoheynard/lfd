import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { HandoverAdjustmentReasonCode } from '@lfd/contracts';
import type { UnconfirmedDeliveryView } from '@lfd/backoffice-contracts';
import {
  FoldDateComponent,
  FoldListboxComponent,
  FoldPanelRef,
  FoldTextareaComponent,
  FoldTimeComponent,
} from 'fold-ng';
import { afterEach, describe, expect, it } from 'vitest';

import { B2B_API_BASE } from '../../../api/api-config';
import { HandoverAdjustmentDialog } from './handover-adjustment-dialog';

/**
 * Ce que ces cas tiennent : « Autre » sans texte ne s'envoie pas, la phrase
 * dit le jour de réception et le mois de facture — le jour prévu sans heure,
 * le jour saisi avec —, l'envoi porte la clé d'intention et la garde sur un
 * réessai, et le refus du serveur s'affiche tel quel, dialogue ouvert.
 *
 * L'instant présent est injecté : aucune date n'est comparée au mur.
 */
const NOW = new Date('2026-11-29T10:00:00.000Z');

const ORDER: UnconfirmedDeliveryView = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  companyId: 'co_1',
  companyName: 'Café des Arts',
  companyTradeName: '',
  serviceDay: '2026-11-27',
  fulfillmentMethod: 'pickup',
  everOnRound: true,
  proposalPendingSince: null,
  totalHtCents: 4_250,
  awaitingRemainder: false,
  remainderPlannedOn: null,
};

const URL = `${B2B_API_BASE}/admin/accounting/adjustments/orders/ord_1/handover`;

interface Harness {
  readonly fixture: ComponentFixture<HandoverAdjustmentDialog>;
  readonly http: HttpTestingController;
  readonly closed: { value: unknown };
}

function open(): Harness {
  const closed: { value: unknown } = { value: 'open' };
  TestBed.configureTestingModule({
    imports: [HandoverAdjustmentDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => (closed.value = value) } },
    ],
  });
  const fixture = TestBed.createComponent(HandoverAdjustmentDialog);
  fixture.componentRef.setInput('data', { order: ORDER, now: NOW });
  fixture.detectChanges();
  return { fixture, http: TestBed.inject(HttpTestingController), closed };
}

function text(fixture: ComponentFixture<HandoverAdjustmentDialog>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function submitButton(fixture: ComponentFixture<HandoverAdjustmentDialog>): HTMLButtonElement {
  return fixture.debugElement.query(By.css('[data-adjustment-submit]'))
    .nativeElement as HTMLButtonElement;
}

function choose(
  fixture: ComponentFixture<HandoverAdjustmentDialog>,
  code: HandoverAdjustmentReasonCode,
): void {
  const listbox = fixture.debugElement.query(By.directive(FoldListboxComponent))
    .componentInstance as FoldListboxComponent<HandoverAdjustmentReasonCode>;
  listbox.selectionChange.emit(code);
  fixture.detectChanges();
}

function setReason(fixture: ComponentFixture<HandoverAdjustmentDialog>, value: string): void {
  const textarea = fixture.debugElement.query(By.directive(FoldTextareaComponent))
    .componentInstance as FoldTextareaComponent;
  textarea.value.set(value);
  fixture.detectChanges();
}

function setMoment(
  fixture: ComponentFixture<HandoverAdjustmentDialog>,
  day: string,
  time: string,
): void {
  const date = fixture.debugElement.query(By.directive(FoldDateComponent))
    .componentInstance as FoldDateComponent;
  const clock = fixture.debugElement.query(By.directive(FoldTimeComponent))
    .componentInstance as FoldTimeComponent;
  date.value.set(day);
  clock.value.set(time);
  fixture.detectChanges();
}

describe('HandoverAdjustmentDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('les motifs sont ceux du contrat, avec leurs libellés', () => {
    const { fixture } = open();
    const listbox = fixture.debugElement.query(By.directive(FoldListboxComponent))
      .componentInstance as FoldListboxComponent<HandoverAdjustmentReasonCode>;

    expect(listbox.options()).toEqual([
      { value: 'not_recorded_in_staff_app', label: "Geste non réalisé sur l'application staff" },
      { value: 'scan_missed', label: 'Scan raté' },
      { value: 'driver_offline', label: 'Livreur sans réseau' },
      { value: 'handed_without_counter', label: 'Remis sans passer au comptoir' },
      { value: 'other', label: 'Autre' },
    ]);
  });

  it('sans motif, rien ne s’envoie', () => {
    const { fixture } = open();

    expect(submitButton(fixture).disabled).toBe(true);
  });

  it('« Autre » sans texte est refusé, et s’envoie dès qu’il est précisé', () => {
    const { fixture } = open();
    choose(fixture, 'other');

    expect(submitButton(fixture).disabled).toBe(true);
    expect(text(fixture)).toContain('Obligatoire pour « Autre »');

    setReason(fixture, '   ');
    expect(submitButton(fixture).disabled).toBe(true);

    setReason(fixture, 'Client pressé');
    expect(submitButton(fixture).disabled).toBe(false);
  });

  it('le compteur suit le texte jusqu’à 400 caractères, et refuse au-delà', () => {
    const { fixture } = open();
    choose(fixture, 'scan_missed');
    setReason(fixture, 'Douchette');

    expect(text(fixture)).toContain('9 / 400 caractères');

    setReason(fixture, 'x'.repeat(401));
    expect(text(fixture)).toContain('Le texte dépasse 400 caractères');
    expect(submitButton(fixture).disabled).toBe(true);
  });

  it('sans heure, la phrase dit le jour prévu de la commande et la facture qui le prendra', () => {
    const { fixture } = open();
    const sentence = fixture.debugElement.query(By.css('[data-adjustment-sentence]'));

    expect(sentence.nativeElement.textContent).toContain(
      'Reçue le 27 novembre 2026 — elle entrera dans la facture du client qui couvre ce jour, ou dans la suivante si celle-ci est déjà émise. Ce jour ne pourra plus changer.',
    );
  });

  it('avec une heure, la phrase dit le jour saisi, sans nommer de mois', () => {
    const { fixture } = open();
    setMoment(fixture, '2026-10-28', '14:00');
    const sentence = fixture.debugElement.query(By.css('[data-adjustment-sentence]'));

    expect(sentence.nativeElement.textContent).toContain('Reçue le 28 octobre 2026');
    // Régression : la phrase disait « la facture d'octobre », fausse pour un client facturé chaque semaine.
    expect(sentence.nativeElement.textContent).not.toContain("facture d'octobre");
    expect(sentence.nativeElement.textContent).toContain('Ce jour ne pourra plus changer.');
  });

  it('un jour sans heure, ou une heure future, se refusent avant l’envoi', () => {
    const { fixture } = open();
    choose(fixture, 'scan_missed');

    setMoment(fixture, '2026-11-28', '');
    expect(fixture.debugElement.query(By.css('[data-adjustment-moment-problem]'))).not.toBeNull();
    expect(submitButton(fixture).disabled).toBe(true);

    setMoment(fixture, '2026-11-29', '18:00');
    expect(text(fixture)).toContain('ne peut pas être dans le futur');
    expect(submitButton(fixture).disabled).toBe(true);
  });

  it('l’envoi porte la clé d’intention, le motif et l’heure de Paris en instant', async () => {
    const { fixture, http, closed } = open();
    choose(fixture, 'driver_offline');
    setMoment(fixture, '2026-11-28', '09:30');
    submitButton(fixture).click();

    const request = http.expectOne(URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.get('Idempotency-Key')).toMatch(/\S+/);
    expect(request.request.body).toEqual({
      reasonCode: 'driver_offline',
      reason: '',
      handedOverAt: '2026-11-28T08:30:00.000Z',
    });
    request.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();

    expect(closed.value).toBe(true);
  });

  it('sans heure, l’envoi dit « heure non connue » (null)', async () => {
    const { fixture, http } = open();
    choose(fixture, 'scan_missed');
    submitButton(fixture).click();

    const request = http.expectOne(URL);
    expect(request.request.body).toEqual({
      reasonCode: 'scan_missed',
      reason: '',
      handedOverAt: null,
    });
    request.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
  });

  it('le refus du serveur s’affiche tel quel, et le réessai garde la même clé', async () => {
    const { fixture, http, closed } = open();
    const refusal = 'Cette commande est déjà retirée : il n’y a rien à rattraper.';
    choose(fixture, 'scan_missed');
    submitButton(fixture).click();

    const first = http.expectOne(URL);
    const key = first.request.headers.get('Idempotency-Key');
    first.flush(
      { code: 'handover.already_handed_over', message: refusal },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(closed.value).toBe('open');
    expect(
      fixture.debugElement.query(By.css('[data-adjustment-error]')).nativeElement.textContent,
    ).toContain(refusal);

    submitButton(fixture).click();
    const second = http.expectOne(URL);
    expect(second.request.headers.get('Idempotency-Key')).toBe(key);
    second.flush({ id: 'adj_1' }, { status: 201, statusText: 'Created' });
    await fixture.whenStable();
  });
});
