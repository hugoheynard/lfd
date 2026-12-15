import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopAnnouncedCartonView,
  FolieShopPackingListView,
  FolieShopShipmentView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { saveBlob } from '../../../shared/download/save-blob';
import { PageGestures } from '../data/gestures';
import { contentLabel } from '../data/order-words';
import { isOnTheWay } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';

const COLUMNS: readonly FoldTableColumn<FolieShopAnnouncedCartonView>[] = [
  { key: 'number', label: 'Carton', value: (row) => row.number },
  { key: 'content', label: 'Contenu annoncé', value: (row) => contentLabel(row.lines) },
];

const IMPORTED_ON = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
});

/**
 * **Les listes de colisage d'un conteneur** (`plan-stock.md`, § 4.4 bis) : ce
 * que chaque fournisseur a annoncé, et le fichier d'origine. Le conteneur ne
 * porte que l'identifiant du fournisseur : **1 appel** par liste pour son nom.
 */
@Component({
  selector: 'app-packing-lists-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    RouterLink,
  ],
  templateUrl: './packing-lists-card.html',
  styleUrl: './packing-lists-card.scss',
})
export class PackingListsCard {
  private readonly api = inject(ShipmentsService);
  private readonly suppliers = inject(SuppliersService);
  protected readonly gestures = new PageGestures();

  readonly shipment = input.required<FolieShopShipmentView>();
  readonly canWrite = input(false);

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: FolieShopAnnouncedCartonView): string => row.number;
  protected readonly editable = computed(
    () => this.canWrite() && isOnTheWay(this.shipment().status),
  );
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());

  constructor() {
    effect(() => {
      const ids = this.shipment().packingLists.map((list) => list.supplierId);
      untracked(() => void this.nameSuppliers(ids));
    });
  }

  protected supplierName(id: string): string {
    return this.names().get(id) ?? 'Fournisseur';
  }

  protected summary({ fileName, importedAt, cartons }: FolieShopPackingListView): string {
    const count = `${String(cartons.length)} ${cartons.length > 1 ? 'cartons' : 'carton'}`;
    return `${fileName}, importé le ${IMPORTED_ON.format(new Date(importedAt))} — ${count}`;
  }

  async download(list: FolieShopPackingListView): Promise<void> {
    await this.gestures.run(
      'Fichier téléchargé.',
      'Le fichier n’a pas pu être téléchargé.',
      async () => {
        saveBlob(await this.api.packingListFile(this.shipment().id, list.id), list.fileName);
      },
    );
  }

  /** Un nom qui ne se lit pas laisse « Fournisseur » : la liste reste lisible. */
  private async nameSuppliers(ids: readonly string[]): Promise<void> {
    const missing = ids.filter((id) => !this.names().has(id));
    const found = await Promise.all(missing.map((id) => this.suppliers.one(id).catch(() => null)));
    this.names.update(
      (names) =>
        new Map([
          ...names,
          ...found.flatMap((supplier) =>
            supplier === null ? [] : [[supplier.id, supplier.name] as const],
          ),
        ]),
    );
  }
}
