import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type OrderCutoffSettingsPatch,
  type OrderCutoffSettingsView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { NotifyService } from '../../../../notify.service';
import { CatalogueService } from '../../../../b2b/catalogue/catalogue.service';
import { commerceOperation } from '../../../../operations/commerce-operation.testing';
import { CommerceOperationsService } from '../../../../operations/commerce-operations.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';
import { SameDayDialog } from './same-day-dialog';

/**
 * **Le jour même, dans son dialogue** (`jour-meme-sur-stock.md`) : il n'envoie
 * que ce qui a changé, relit et rend le réglage ; un refus garde la saisie.
 */

class FakeSettings {
  readonly patches: OrderCutoffSettingsPatch[] = [];
  refusal: unknown = null;

  constructor(public current: OrderCutoffSettingsView) {}

  read(): Promise<OrderCutoffSettingsView> {
    return Promise.resolve(this.current);
  }

  update(patch: OrderCutoffSettingsPatch): Promise<void> {
    this.patches.push(patch);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.current = { ...this.current, ...definedOf(patch), updatedBy: 'Hugo' };
    return Promise.resolve();
  }
}

/** La rustine sans ses clés absentes, comme le serveur la lit. */
function definedOf(patch: OrderCutoffSettingsPatch): Partial<OrderCutoffSettingsView> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
}

const close = vi.fn();

async function mount(
  api: FakeSettings,
  permissions: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'],
): Promise<ComponentFixture<SameDayDialog>> {
  close.mockClear();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [SameDayDialog],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: api },
      { provide: NotifyService, useValue: { success: () => undefined } },
      { provide: FoldPanelRef, useValue: { close } },
      {
        provide: CommerceOperationsService,
        useValue: {
          list: () =>
            Promise.resolve([
              commerceOperation({
                key: 'galette-2027',
                name: { fr: 'Galette des rois' },
                state: 'open',
              }),
            ]),
        },
      },
      {
        provide: CatalogueService,
        useValue: {
          list: () => Promise.resolve([{ sku: 'PAI-001-1', name: 'Baguette', categoryId: 'pain' }]),
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(SameDayDialog);
  fixture.componentRef.setInput('data', { settings: api.current });
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const element = (fixture: ComponentFixture<SameDayDialog>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('SameDayDialog', () => {
  it('part des réglages servis, sans rien à enregistrer', async () => {
    const fixture = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS));

    const text = element(fixture).textContent ?? '';
    expect(text).toContain('Particuliers : commander pour aujourd’hui');
    expect(text).toContain('Pros en ligne (hors comptoir)');
    expect(fixture.componentInstance['draft']()).toEqual({
      sameDayPublicAllowed: false,
      sameDayPublicSelection: null,
      sameDayProAllowed: false,
      sameDayProOnline: false,
      sameDayProWithoutCredit: 'refuse',
      shelfHoldMinutes: 30,
    });
    expect(fixture.componentInstance['patch']()).toBeNull();
  });

  it('n’envoie que ce qui a changé, puis rend le réglage relu', async () => {
    const api = new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS);
    const fixture = await mount(api);
    const card = fixture.componentInstance;

    card['set']('sameDayProAllowed', true);
    card['set']('sameDayProWithoutCredit', 'payment_link');
    card['set']('shelfHoldMinutes', 15);
    await card['submit']();

    expect(api.patches).toEqual([
      { sameDayProAllowed: true, sameDayProWithoutCredit: 'payment_link', shelfHoldMinutes: 15 },
    ]);
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ shelfHoldMinutes: 15 }));
  });

  it('une durée vidée ne s’enregistre pas', async () => {
    const fixture = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS));
    const card = fixture.componentInstance;

    card['set']('sameDayPublicAllowed', true);
    card['set']('shelfHoldMinutes', null);

    expect(card['canSubmit']()).toBe(false);
  });

  it('dit un refus du serveur et garde le brouillon', async () => {
    const api = new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS);
    api.refusal = new Error('refusé');
    const fixture = await mount(api);
    const card = fixture.componentInstance;

    card['set']('shelfHoldMinutes', 15);
    await card['submit']();
    fixture.detectChanges();

    expect(element(fixture).querySelector('fold-callout[variant="alert"]')).not.toBeNull();
    expect(card['draft']().shelfHoldMinutes).toBe(15);
    expect(close).not.toHaveBeenCalled();
  });
});

describe('SameDayDialog — la sélection des particuliers', () => {
  const OPEN = { ...DEFAULT_ORDER_CUTOFF_SETTINGS, sameDayPublicAllowed: true };
  const READ: readonly StaffPermission[] = [
    'lfc_order_settings:write',
    'lfc_operations:read',
    'lfc_catalog:read',
  ];
  const settle = async (fixture: ComponentFixture<SameDayDialog>): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('ne se propose que si les particuliers ont aujourd’hui', async () => {
    const closed = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS));
    expect(element(closed).querySelector('[data-same-day-public-scope]')).toBeNull();
    const open = await mount(new FakeSettings(OPEN));
    expect(element(open).querySelector('[data-same-day-public-scope]')).not.toBeNull();
    expect(element(open).querySelector('app-same-day-selection')).toBeNull();
  });

  it('vide, ne s’enregistre pas ; avec une opération et un article, n’envoie qu’elle', async () => {
    const api = new FakeSettings(OPEN);
    const fixture = await mount(api, READ);
    const card = fixture.componentInstance;

    card['setPublicScope']('selection');
    await settle(fixture);
    expect(card['canSubmit']()).toBe(false);
    expect(element(fixture).querySelector('[data-same-day-selection-empty]')).not.toBeNull();

    card['set']('sameDayPublicSelection', { operationKeys: ['galette-2027'], skus: ['PAI-001-1'] });
    await settle(fixture);
    const text = element(fixture).textContent ?? '';
    expect(text).toContain('Galette des rois');
    expect(text).toContain('Baguette');

    await card['submit']();
    expect(api.patches).toEqual([
      { sameDayPublicSelection: { operationKeys: ['galette-2027'], skus: ['PAI-001-1'] } },
    ]);
  });

  it('retirer la dernière ligne vide la sélection sans revenir à tout', async () => {
    const fixture = await mount(
      new FakeSettings({
        ...OPEN,
        sameDayPublicSelection: { operationKeys: [], skus: ['PAI-001-1'] },
      }),
      READ,
    );
    await settle(fixture);
    element(fixture)
      .querySelector<HTMLButtonElement>('[data-same-day-products] .item button')
      ?.click();
    await settle(fixture);
    expect(fixture.componentInstance['draft']().sameDayPublicSelection).toEqual({
      operationKeys: [],
      skus: [],
    });
    expect(fixture.componentInstance['canSubmit']()).toBe(false);
  });

  it('revient à tout le catalogue', async () => {
    const api = new FakeSettings({
      ...OPEN,
      sameDayPublicSelection: { operationKeys: ['galette-2027'], skus: [] },
    });
    const fixture = await mount(api, READ);
    fixture.componentInstance['setPublicScope']('everything');
    await fixture.componentInstance['submit']();
    expect(api.patches).toEqual([{ sameDayPublicSelection: null }]);
  });
});
