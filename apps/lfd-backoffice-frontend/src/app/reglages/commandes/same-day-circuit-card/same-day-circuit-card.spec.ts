import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type OrderCutoffSettingsPatch,
  type OrderCutoffSettingsView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CatalogueService } from '../../../b2b/catalogue/catalogue.service';
import { commerceOperation } from '../../../operations/commerce-operation.testing';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { SameDayCircuitCard } from './same-day-circuit-card';

/**
 * **Le circuit du jour J** (lot L3, `jour-meme-sur-stock.md`) : la
 * carte lit, n'envoie que ce qui a changé, et dit qu'elle n'a pas encore
 * d'effet.
 */

class FakeSettings {
  readonly patches: OrderCutoffSettingsPatch[] = [];
  refusal: unknown = null;

  constructor(private current: OrderCutoffSettingsView | Error) {}

  read(): Promise<OrderCutoffSettingsView> {
    return this.current instanceof Error
      ? Promise.reject(this.current)
      : Promise.resolve(this.current);
  }

  update(patch: OrderCutoffSettingsPatch): Promise<void> {
    this.patches.push(patch);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    const before = this.current instanceof Error ? DEFAULT_ORDER_CUTOFF_SETTINGS : this.current;
    this.current = { ...before, ...definedOf(patch), updatedBy: 'Hugo' };
    return Promise.resolve();
  }
}

/** La rustine sans ses clés absentes, comme le serveur la lit. */
function definedOf(patch: OrderCutoffSettingsPatch): Partial<OrderCutoffSettingsView> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
}

async function mount(
  api: FakeSettings,
  permissions: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'],
): Promise<ComponentFixture<SameDayCircuitCard>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [SameDayCircuitCard],
    providers: [
      { provide: OrderCutoffSettingsService, useValue: api },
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
  const fixture = TestBed.createComponent(SameDayCircuitCard);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const element = (fixture: ComponentFixture<SameDayCircuitCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('SameDayCircuitCard', () => {
  it('lit les réglages, tous fermés par défaut, sans plus dire qu’ils attendent (L6)', async () => {
    const fixture = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS));

    const text = element(fixture).textContent ?? '';
    expect(text).toContain('Particuliers : commander pour aujourd’hui');
    expect(text).toContain('Pros en ligne (hors comptoir)');
    expect(text).not.toContain('ne prennent pas encore effet');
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

  it('n’envoie que ce qui a changé, puis relit', async () => {
    const api = new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS);
    const fixture = await mount(api);
    const card = fixture.componentInstance;

    card['set']('sameDayProAllowed', true);
    card['set']('sameDayProWithoutCredit', 'payment_link');
    card['set']('shelfHoldMinutes', 15);
    await card['save']();

    expect(api.patches).toEqual([
      { sameDayProAllowed: true, sameDayProWithoutCredit: 'payment_link', shelfHoldMinutes: 15 },
    ]);
    expect(card['settings']()?.shelfHoldMinutes).toBe(15);
    expect(card['patch']()).toBeNull();
  });

  it('une durée vidée ne s’enregistre pas', async () => {
    const fixture = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS));
    const card = fixture.componentInstance;

    card['set']('sameDayPublicAllowed', true);
    card['set']('shelfHoldMinutes', null);

    expect(card['canSave']()).toBe(false);
  });

  it('dit un refus du serveur et garde le brouillon', async () => {
    const api = new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS);
    api.refusal = new Error('refusé');
    const fixture = await mount(api);
    const card = fixture.componentInstance;

    card['set']('shelfHoldMinutes', 15);
    await card['save']();
    fixture.detectChanges();

    expect(element(fixture).querySelector('fold-callout[variant="alert"]')).not.toBeNull();
    expect(card['draft']()?.shelfHoldMinutes).toBe(15);
  });

  it('sans `lfc_order_settings:write`, montre les réglages sans bouton d’enregistrement', async () => {
    const fixture = await mount(new FakeSettings(DEFAULT_ORDER_CUTOFF_SETTINGS), [
      'lfc_order_settings:read',
    ]);

    expect(element(fixture).querySelector('[data-same-day-circuit-save]')).toBeNull();
  });

  it('propose de réessayer quand la lecture échoue', async () => {
    const fixture = await mount(new FakeSettings(new Error('panne')));

    expect(element(fixture).textContent).toContain('Impossible de charger les réglages du jour J');
  });
});

describe('SameDayCircuitCard — la sélection des particuliers', () => {
  const OPEN = { ...DEFAULT_ORDER_CUTOFF_SETTINGS, sameDayPublicAllowed: true };
  const READ: readonly StaffPermission[] = [
    'lfc_order_settings:write',
    'lfc_operations:read',
    'lfc_catalog:read',
  ];
  const settle = async (fixture: ComponentFixture<SameDayCircuitCard>): Promise<void> => {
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
    expect(card['canSave']()).toBe(false);
    expect(element(fixture).querySelector('[data-same-day-selection-empty]')).not.toBeNull();

    card['set']('sameDayPublicSelection', { operationKeys: ['galette-2027'], skus: ['PAI-001-1'] });
    await settle(fixture);
    const text = element(fixture).textContent ?? '';
    expect(text).toContain('Galette des rois');
    expect(text).toContain('Baguette');

    await card['save']();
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
    expect(fixture.componentInstance['draft']()?.sameDayPublicSelection).toEqual({
      operationKeys: [],
      skus: [],
    });
    expect(fixture.componentInstance['canSave']()).toBe(false);
  });

  it('revient à tout le catalogue', async () => {
    const api = new FakeSettings({
      ...OPEN,
      sameDayPublicSelection: { operationKeys: ['galette-2027'], skus: [] },
    });
    const fixture = await mount(api, READ);
    fixture.componentInstance['setPublicScope']('everything');
    await fixture.componentInstance['save']();
    expect(api.patches).toEqual([{ sameDayPublicSelection: null }]);
  });
});
