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
import { Router, RouterLink } from '@angular/router';
import type {
  FolieShopPackingListColumns,
  FolieShopPackingListPreviewView,
  FolieShopPackingListRequest,
  FolieShopShipmentView,
  FolieShopSupplierView,
} from '@lfd/backoffice-contracts';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFileDropzoneComponent,
  FoldIconComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { NotifyService } from '../../../notify.service';
import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { correctionsOf, removedItems, type RowDraft } from '../data/packing-corrections';
import { isOnTheWay } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';
import { PackingColumnsForm } from '../packing-columns-form/packing-columns-form';
import { PackingReductions } from '../packing-reductions/packing-reductions';
import { PackingSourceForm } from '../packing-source-form/packing-source-form';
import { PackingRowsTable } from '../packing-rows-table/packing-rows-table';

/** Le refus de l'API quand les colonnes ne vont pas avec ce fichier. */
const LAYOUT_INVALID = 'folie_shop.packing_list.layout_invalid';
const IMPORT_SUBJECT = 'import-packing-list';

/** Les fichiers proposés au choix ; l'API, elle, reconnaît le format au contenu. */
const ACCEPTED_FILES =
  '.csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type PackingSource = Pick<FolieShopPackingListPreviewView, 'sheets' | 'headerChoices'>;

/**
 * **Importer la liste de colisage d'un fournisseur** (`plan-stock.md`,
 * § 4.4 bis) : le fichier, CSV ou Excel, ses colonnes la première fois,
 * l'aperçu qu'on corrige ligne à ligne, puis la confirmation.
 *
 * Ce qui se confirme est exactement ce que le dernier aperçu a lu : une
 * correction pas encore relue ferme le bouton. Le serveur relit le fichier, et
 * refuse si une ligne doit partir du conteneur sans que cet aperçu l'ait montrée.
 *
 * **2 appels** à l'ouverture : le conteneur, les fournisseurs en service.
 */
@Component({
  selector: 'app-packing-list-import-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFileDropzoneComponent,
    FoldIconComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    PackingColumnsForm,
    PackingReductions,
    PackingRowsTable,
    PackingSourceForm,
    RouterLink,
  ],
  templateUrl: './packing-list-import-page.html',
  styleUrl: './packing-list-import-page.scss',
})
export class PackingListImportPage {
  private readonly api = inject(ShipmentsService);
  private readonly suppliersApi = inject(SuppliersService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  /** Le segment `:id` de la route : le conteneur. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'closed' | 'ready'>('loading');
  private readonly shipment = signal<FolieShopShipmentView | null>(null);
  private readonly suppliers = signal<readonly FolieShopSupplierView[]>([]);
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly supplierId = signal<string | null>(null);
  protected readonly file = signal<File | null>(null);
  protected readonly accepted = ACCEPTED_FILES;
  /** `null` : la feuille et la ligne d'en-têtes que l'API propose. */
  protected readonly sheet = signal<string | null>(null);
  protected readonly headerLine = signal<number | null>(null);
  /** Ce que le fichier donne à choisir ; reste à l'écran quand une lecture est refusée. */
  protected readonly source = signal<PackingSource | null>(null);
  protected readonly columnsProblem = signal<string | null>(null);
  /** `null` : celles que l'API a retenues pour ce fournisseur. */
  protected readonly columns = signal<FolieShopPackingListColumns | null>(null);
  protected readonly columnsOpen = signal(false);
  /** Les en-têtes du fichier ; `null` tant que l'API ne les a pas rendus. */
  protected readonly headers = signal<readonly string[] | null>(null);
  readonly drafts = signal<ReadonlyMap<number, RowDraft>>(new Map());
  protected readonly preview = signal<FolieShopPackingListPreviewView | null>(null);
  private readonly previewedCorrections = signal('');

  protected readonly backLabel = computed(() =>
    `Conteneur ${this.shipment()?.reference ?? ''}`.trim(),
  );
  protected readonly supplierOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.suppliers().map(({ id, name }) => ({ value: id, label: name })),
  );
  private readonly corrections = computed(() => correctionsOf(this.drafts()));
  protected readonly stale = computed(
    () => JSON.stringify(this.corrections()) !== this.previewedCorrections(),
  );
  readonly canConfirm = computed(() => this.preview()?.confirmable === true && !this.stale());
  protected readonly summary = computed(() => {
    const rows = this.preview()?.rows ?? [];
    const count = (outcome: (typeof rows)[number]['outcome']): string =>
      String(rows.filter((row) => row.outcome === outcome).length);
    return `${count('matched')} rattachées, ${count('problem')} à corriger, ${count('discarded')} écartées.`;
  });

  protected readonly confirmMessage = computed(() => {
    const replaced = 'Les articles de ce fournisseur seront remplacés par ceux de la liste.';
    const closed = this.preview()?.reductions.some(({ orderClosed }) => orderClosed) ?? false;
    return closed
      ? `${replaced} Des pièces d’une commande soldée partent, et ne pourront pas être remises dans ce conteneur.`
      : replaced;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  /** Un autre fournisseur a ses colonnes et ses commandes : rien de l'ancien ne reste. */
  async chooseSupplier(id: string): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.supplierId.set(id);
    this.headerLine.set(null);
    this.forgetPreview();
    await this.read();
  }

  async pick(files: readonly File[]): Promise<void> {
    const [file] = files;
    if (file === undefined || this.busy()) {
      return;
    }
    this.file.set(file);
    this.sheet.set(null);
    this.headerLine.set(null);
    this.source.set(null);
    this.forgetPreview({ keepColumns: true });
    await this.read();
  }

  /** Une autre feuille ou une autre ligne a ses propres en-têtes : les colonnes se proposent de nouveau. */
  async chooseSource(sheet: string | null, headerLine: number | null): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.sheet.set(sheet);
    this.headerLine.set(headerLine);
    this.forgetPreview();
    await this.read();
  }

  async chooseColumns(columns: FolieShopPackingListColumns): Promise<void> {
    this.columns.set(columns);
    await this.read();
  }

  protected openColumns(): void {
    this.columnsOpen.set(true);
  }

  /** Lit le fichier avec les colonnes et les corrections du moment ; n'écrit rien. */
  async read(): Promise<void> {
    const [file, request] = [this.file(), this.request()];
    if (file === null || request === null) {
      return;
    }
    await this.run('Le fichier n’a pas pu être lu.', async () => {
      const preview = await this.api.previewPackingList(this.id(), file, request);
      this.headers.set(preview.headers);
      this.source.set(preview);
      this.sheet.set(preview.sheet);
      this.headerLine.set(preview.headerLine);
      this.columnsProblem.set(preview.columnsProblem);
      this.columns.set(preview.columns);
      this.columnsOpen.set(preview.columns === null);
      this.previewedCorrections.set(JSON.stringify(request.corrections));
      this.preview.set(preview);
    });
  }

  async confirm(): Promise<void> {
    const [file, read, preview] = [this.file(), this.request(), this.preview()];
    if (file === null || read === null || preview === null || !this.canConfirm()) {
      return;
    }
    const request = { ...read, seenRemovals: removedItems(preview.reductions) };
    await this.run('La liste n’a pas pu être importée.', async () => {
      await sentOnce(this.intents, IMPORT_SUBJECT, (key) =>
        this.api.importPackingList(this.id(), file, request, key),
      );
      this.notify.success('Liste importée : le conteneur est rempli.');
      await this.router.navigate(['/folie-shop/achats/conteneurs', this.id()]);
    });
  }

  private request(): FolieShopPackingListRequest | null {
    const supplierId = this.supplierId();
    return supplierId === null
      ? null
      : {
          supplierId,
          sheet: this.sheet(),
          headerLine: this.headerLine(),
          columns: this.columns(),
          corrections: this.corrections(),
          seenRemovals: null,
        };
  }

  /** Les colonnes désignées sur un fichier valent souvent pour le suivant, jamais pour une autre feuille. */
  private forgetPreview({ keepColumns = false } = {}): void {
    if (!keepColumns) {
      this.columns.set(null);
    }
    this.headers.set(null);
    this.preview.set(null);
    this.drafts.set(new Map());
    this.columnsOpen.set(false);
  }

  private async run(fallback: string, work: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await work();
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, fallback));
      // Les colonnes retenues ne vont pas avec ce fichier : on les redésigne.
      if (httpErrorCode(error) === LAYOUT_INVALID) {
        this.columnsOpen.set(true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      const [shipment, suppliers] = await Promise.all([
        this.api.one(id),
        this.suppliersApi.list('active'),
      ]);
      this.shipment.set(shipment);
      this.suppliers.set(suppliers);
      this.state.set(isOnTheWay(shipment.status) ? 'ready' : 'closed');
    } catch {
      this.state.set('error');
    }
  }
}
