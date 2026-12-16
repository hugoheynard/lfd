import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopPackingListColumns,
  FolieShopPackingListPreviewView,
  FolieShopPackingListRequest,
  FolieShopShipmentStatus,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { packingReduction, packingRow } from '../__tests__/packing-fixture';
import { SHIPMENT, SUPPLIER } from '../__tests__/purchasing-fixture';
import { EMPTY_ROW_DRAFT } from '../data/packing-corrections';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';
import { PackingListImportPage } from './packing-list-import-page';

const COLUMNS: FolieShopPackingListColumns = {
  carton: 'CTN',
  pieces: 'QTY',
  code: 'SKU',
  supplierReference: null,
  size: null,
  colour: null,
};
const READY: FolieShopPackingListPreviewView = {
  sheets: [],
  sheet: null,
  headerLine: 1,
  headerChoices: [{ line: 1, text: 'CTN · QTY · SKU' }],
  columnsProblem: null,
  headers: ['CTN', 'QTY', 'SKU'],
  columns: COLUMNS,
  rows: [packingRow()],
  reductions: [],
  confirmable: true,
};
const FILE = new File(['CTN;QTY;SKU'], 'colisage.csv');

async function render(
  first: FolieShopPackingListPreviewView = READY,
  status: FolieShopShipmentStatus = 'in_transit',
) {
  const api = {
    one: vi.fn(async () => ({ ...SHIPMENT, status })),
    previewPackingList: vi.fn(
      async (_id: string, _file: File, _request: FolieShopPackingListRequest) => first,
    ),
    importPackingList: vi.fn(
      async (_id: string, _file: File, _request: FolieShopPackingListRequest, _key: string) => ({
        id: 'list_new',
      }),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: ShipmentsService, useValue: api },
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(PackingListImportPage);
  fixture.componentRef.setInput('id', 'shp_1');
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    navigate,
  };
}

describe('PackingListImportPage', () => {
  it('lit avec les colonnes retenues, puis confirme celles de l’aperçu', async () => {
    const { fixture, page, root, api, navigate } = await render();
    await page.chooseSupplier('sup_1');
    expect(api.previewPackingList).not.toHaveBeenCalled();
    await page.pick([FILE]);
    expect(api.previewPackingList).toHaveBeenCalledWith('shp_1', FILE, {
      supplierId: 'sup_1',
      sheet: null,
      headerLine: null,
      columns: null,
      corrections: [],
      seenRemovals: null,
    });
    await settled(fixture);
    expect(root.querySelector('[data-confirm]')).not.toBeNull();
    await Promise.all([page.confirm(), page.confirm()]);
    expect(api.importPackingList).toHaveBeenCalledExactlyOnceWith(
      'shp_1',
      FILE,
      {
        supplierId: 'sup_1',
        sheet: null,
        headerLine: 1,
        columns: COLUMNS,
        corrections: [],
        seenRemovals: [],
      },
      expect.any(String),
    );
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/achats/conteneurs', 'shp_1']);
  });

  it('demande les colonnes quand ce fournisseur n’en a pas encore', async () => {
    const { fixture, page, root } = await render({
      ...READY,
      columns: null,
      rows: [],
      confirmable: false,
    });
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    await settled(fixture);
    expect(root.querySelector('[data-columns]')).not.toBeNull();
    expect(root.querySelector('[data-preview]')).toBeNull();
  });

  it('des colonnes retenues qui ne vont plus avec le fichier se redésignent', async () => {
    const { fixture, page, root, api } = await render();
    api.previewPackingList.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: {
          code: 'folie_shop.packing_list.layout_invalid',
          message: 'Les colonnes ne vont pas : le fichier n’a pas de colonne « CTN ».',
        },
      }),
    );
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('« CTN »');
    expect(root.querySelector('[data-columns]')).not.toBeNull();
  });

  it('d’un classeur, confirme la feuille et la ligne d’en-têtes que l’aperçu a lues', async () => {
    const { fixture, page, root, api } = await render({
      ...READY,
      sheets: ['Adresse', 'Cartons'],
      sheet: 'Adresse',
      headerLine: 4,
    });
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    await settled(fixture);
    expect(root.querySelector('[data-sheet]')).not.toBeNull();
    api.previewPackingList.mockResolvedValue({ ...READY, sheet: 'Cartons', headerLine: 2 });
    await page.chooseSource('Cartons', null);
    expect(api.previewPackingList.mock.lastCall?.[2]).toMatchObject({
      sheet: 'Cartons',
      headerLine: null,
      columns: null,
    });
    await page.confirm();
    expect(api.importPackingList.mock.calls[0]?.[2]).toMatchObject({
      sheet: 'Cartons',
      headerLine: 2,
    });
  });

  it('dit pourquoi les colonnes retenues ne vont plus, avec celles du fichier à choisir', async () => {
    const { fixture, page, root } = await render({
      ...READY,
      columns: null,
      columnsProblem: 'Les colonnes ne vont pas : pas de colonne « Box ».',
      rows: [],
      confirmable: false,
    });
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    await settled(fixture);
    expect(root.querySelector('[data-columns-misfit]')?.textContent).toContain('« Box »');
  });

  it('montre ce qui diminue, et confirme les seuls départs qu’elle a montrés', async () => {
    const { fixture, page, root, api } = await render({
      ...READY,
      reductions: [
        packingReduction({ orderItemId: 'lowered', after: 4 }),
        packingReduction({ orderItemId: 'gone', orderClosed: true }),
      ],
    });
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    await settled(fixture);
    expect(root.querySelector('app-packing-reductions')).not.toBeNull();
    await page.confirm();
    expect(api.importPackingList.mock.calls[0]?.[2].seenRemovals).toEqual(['gone']);
  });

  it('une correction pas encore relue ferme la confirmation', async () => {
    const { page, api } = await render();
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    page.drafts.set(new Map([[2, { ...EMPTY_ROW_DRAFT, pieces: 12 }]]));
    expect(page.canConfirm()).toBe(false);
    await page.confirm();
    expect(api.importPackingList).not.toHaveBeenCalled();
    await page.read();
    expect(page.canConfirm()).toBe(true);
    await page.confirm();
    expect(api.importPackingList.mock.calls[0]?.[2].corrections).toEqual([
      { line: 2, discarded: false, sku: null, pieces: 12, carton: null },
    ]);
  });

  it('un autre fichier oublie les corrections du premier', async () => {
    const { page, api } = await render();
    await page.chooseSupplier('sup_1');
    await page.pick([FILE]);
    page.drafts.set(new Map([[2, { ...EMPTY_ROW_DRAFT, discarded: true }]]));
    await page.pick([new File(['x'], 'autre.csv')]);
    expect(api.previewPackingList.mock.lastCall?.[2].corrections).toEqual([]);
  });

  it('arrivé, le conteneur ne prend plus de liste', async () => {
    const { root } = await render(READY, 'arrived');
    expect(root.textContent).toContain('Ce conteneur ne se remplit plus');
    expect(root.querySelector('fold-file-dropzone')).toBeNull();
  });
});
