import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import { MAX_DOSSIER_COPIES } from '@lfd/backoffice-contracts';
import type {
  DossierPublicPickupLayout,
  PrintOptionRun,
  ProductionDossierCopies,
  ProductionDossierPart,
  ProductionPrintOptionsView,
  ProvisionalPrintOrders,
  ProvisionalPrintPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldChoiceRowComponent,
  FoldEmptyStateComponent,
  FoldFieldsetComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSearchComponent,
  type FoldChoiceOption,
  type FoldPanelContent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { DossierPrintService, type FrozenDossierSelection } from '../../../dossier-print.service';
import {
  availableParts,
  DOSSIER_PART_LABELS,
  FALLBACK_COPIES,
  housePartsOf,
  isCopyCount,
} from '../../../dossier-parts';
import { serverMessageOf } from '../../../server-message';
import { blobRefusalMessage } from '../../../../shared/download/blob-refusal';
import { GestureIntents } from '../../../../shared/gesture-intents';

/**
 * Ce que l'écran du dossier passe à la fenêtre. `present` ouvre le PDF dans
 * un nouvel onglet et rend l'URL objet si le navigateur l'a bloqué (`null`
 * sinon) : l'URL appartient à l'écran, qui la révoque au PDF suivant ou à sa
 * destruction — jamais à la fermeture de la fenêtre, qui couperait un onglet
 * encore en train de charger.
 */
export interface DossierPrintDialogData {
  readonly date: string;
  readonly dayLabel: string;
  readonly present: (pdf: Blob) => string | null;
}

/**
 * Comment choisir les commandes : par les cases de la liste (toutes cochées =
 * « toutes », sinon « choisies »), ou « nouvelles ou modifiées depuis #N ».
 */
export type OrdersMode = 'list' | 'since';

/** L'heure d'un tirage, à l'heure de Paris — celle du bandeau imprimé. */
const PRINT_TIME = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

/** « #3 (10:42) ». */
export function runLabel(print: PrintOptionRun): string {
  return `#${String(print.run)} (${PRINT_TIME.format(new Date(print.printedAt))})`;
}

type LoadState = 'loading' | 'ready' | 'error';

/** Le format des retraits particuliers pour CE tirage : celui de la maison, ou forcé. */
export type PickupLayoutChoice = 'house' | DossierPublicPickupLayout;

const PICKUP_LAYOUT_CHOICES: readonly {
  readonly value: PickupLayoutChoice;
  readonly label: string;
}[] = [
  { value: 'house', label: 'Comme le réglage' },
  { value: 'sheets', label: 'Un bon par commande' },
  { value: 'table', label: 'Un tableau par point de retrait' },
  { value: 'table_and_notes', label: 'Un tableau par point de retrait, et les BL' },
];

/**
 * **La fenêtre d'impression du dossier du jour** (
 * `documentation/fournil/dossier-prod-du-jour.md`).
 *
 * Avant l'arrêt, elle tire une **impression provisoire** numérotée, des
 * commandes en direct ; après, elle réimprime des parties du dossier figé,
 * sans numéro. Les parties réglées pour la maison sont cochées à l'ouverture
 * (Réglages › Production) : « Imprimer » sans rien toucher
 * rend le dossier entier (archivé, après l'arrêt).
 *
 * Elle reste ouverte après un tirage et se relit : le nouveau numéro entre
 * dans « depuis #N », et l'alerte « la journée a changé » s'éteint.
 */
@Component({
  selector: 'app-dossier-print-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldChoiceRowComponent,
    FoldEmptyStateComponent,
    FoldFieldsetComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldSearchComponent,
  ],
  templateUrl: './dossier-print-dialog.html',
  styleUrl: './dossier-print-dialog.scss',
})
export class DossierPrintDialog implements FoldPanelContent<DossierPrintDialogData>, OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'xl', surface: 'solid' };

  readonly data = input.required<DossierPrintDialogData>();

  private readonly api = inject(DossierPrintService);
  private readonly panel = inject(FoldPanelRef<void>);
  private readonly intents = new GestureIntents();

  protected readonly partLabels = DOSSIER_PART_LABELS;
  protected readonly maxCopies = MAX_DOSSIER_COPIES;
  protected readonly runLabel = runLabel;
  protected readonly pickupLayouts = PICKUP_LAYOUT_CHOICES;
  /** Forcer le format fait du tirage un extrait, jamais archivé. */
  protected readonly pickupLayout = signal<PickupLayoutChoice>('house');

  protected readonly state = signal<LoadState>('loading');
  protected readonly options = signal<ProductionPrintOptionsView | null>(null);

  protected readonly parts = signal<ReadonlySet<ProductionDossierPart>>(new Set());
  /** Les exemplaires de chaque partie ; `null` : le champ est vide, le tirage attend. */
  protected readonly copies =
    signal<Readonly<Record<ProductionDossierPart, number | null>>>(FALLBACK_COPIES);
  /** Les nombres de la maison (Réglages › Production) : la fenêtre en part. */
  private readonly house = computed(() => this.options()?.defaultCopies ?? FALLBACK_COPIES);
  protected readonly allGroups = signal(true);
  protected readonly groups = signal<ReadonlySet<string>>(new Set());
  protected readonly ordersMode = signal<OrdersMode>('list');
  protected readonly sinceRun = signal<number | null>(null);
  /** Les commandes cochées ; toutes à l'ouverture, et à chaque relecture si toutes l'étaient. */
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  /** Le terme de recherche : il masque des lignes, il ne décoche rien. */
  protected readonly search = signal('');

  protected readonly printing = signal(false);
  protected readonly error = signal<string | null>(null);
  /** L'URL du PDF quand le navigateur a bloqué l'onglet : on propose de le télécharger. */
  protected readonly blockedUrl = signal<string | null>(null);

  protected readonly arrested = computed(() => this.options()?.arrested ?? false);
  protected readonly prints = computed(() => this.options()?.prints ?? []);
  protected readonly lastPrint = computed(() => this.prints().at(-1) ?? null);
  /** Les fiches de fonction du jour : sans elles, la partie ne se coche pas. */
  protected readonly functionSheets = computed(() => this.options()?.functionSheets ?? []);
  protected readonly functionSheetsLabel = computed(() => {
    const count = this.functionSheets().length;
    return count === 0
      ? 'Aucune fiche de fonction ce jour'
      : `${String(count)} fiche${count > 1 ? 's' : ''} du jour`;
  });
  /** Les parties que la journée peut imprimer, dans l'ordre du papier. */
  private readonly availableParts = computed(() =>
    availableParts(this.functionSheets().length > 0),
  );
  protected readonly orders = computed(() => this.options()?.orders ?? []);
  /** Les commandes que la recherche laisse voir (référence ou client, sans appel serveur). */
  protected readonly visibleOrders = computed(() => {
    const term = normalized(this.search().trim());
    if (term === '') return this.orders();
    return this.orders().filter(
      (order) =>
        normalized(order.reference).includes(term) ||
        normalized(order.customerLabel).includes(term),
    );
  });
  protected readonly allChosen = computed(() =>
    this.orders().every((order) => this.chosen().has(order.orderId)),
  );
  protected readonly chosenCount = computed(
    () => this.orders().filter((order) => this.chosen().has(order.orderId)).length,
  );
  protected readonly chosenLabel = computed(() => {
    const count = this.chosenCount();
    const total = this.orders().length;
    return `${String(count)} commande${count > 1 ? 's' : ''} sélectionnée${count > 1 ? 's' : ''} sur ${String(total)}`;
  });
  protected readonly groupNames = computed(() => this.options()?.groups ?? []);
  protected readonly groupsLegend = computed(() =>
    this.options()?.grouping === 'workstation' ? 'Postes' : 'Rayons',
  );

  /** « Nouvelles ou modifiées » : avant l'arrêt, et s'il y a déjà eu une impression. */
  protected readonly sinceAvailable = computed(() => !this.arrested() && this.prints().length > 0);
  protected readonly modes = computed<readonly FoldChoiceOption[]>(() => [
    { key: 'list', label: 'Commandes cochées' },
    { key: 'since', label: 'Nouvelles ou modifiées' },
  ]);

  protected readonly runOptions = computed(() =>
    this.prints().map((print) => ({ value: print.run, label: runLabel(print) })),
  );

  /** La sélection est-elle imprimable ? Le serveur refuserait une liste vide. */
  protected readonly ready = computed(() => {
    if (this.parts().size === 0) return false;
    if (this.chosenCopies() === null) return false;
    if (!this.allGroups() && this.groups().size === 0) return false;
    const mode = this.ordersMode();
    if (mode === 'since') return this.sinceRun() !== null;
    return this.orders().length === 0 || this.chosenCount() > 0;
  });

  protected readonly fileName = computed(() => `dossier-${this.data().date}.pdf`);

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const options = await this.api.printOptions(this.data().date);
      const everyChosen = this.options() === null || this.allChosen();
      const firstLoad = this.options() === null;
      const hadSheets = (this.options()?.functionSheets.length ?? 0) > 0;
      this.options.set(options);
      // À l'ouverture seulement : une relecture après un tirage garde la saisie.
      if (firstLoad) {
        this.copies.set(options.defaultCopies ?? FALLBACK_COPIES);
        this.parts.set(new Set(housePartsOf(options)));
      }
      if (everyChosen) this.chosen.set(new Set(options.orders.map((order) => order.orderId)));
      if (options.functionSheets.length === 0) {
        this.togglePart('functionSheets', false);
      } else if (!hadSheets) {
        // Une fiche arrive pendant que la fenêtre est ouverte : sauf si la
        // maison retire cette partie.
        this.togglePart('functionSheets', housePartsOf(options).includes('functionSheets'));
      }
      this.sinceRun.set(options.prints.at(-1)?.run ?? null);
      if (this.ordersMode() === 'since' && (options.arrested || options.prints.length === 0)) {
        this.ordersMode.set('list');
      }
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected togglePart(part: ProductionDossierPart, checked: boolean): void {
    this.parts.update((parts) => toggled(parts, part, checked));
  }

  protected setCopies(part: ProductionDossierPart, count: number | null): void {
    this.copies.update((copies) => ({ ...copies, [part]: count }));
  }

  /**
   * Les exemplaires des parties cochées qui s'écartent du défaut ; `null`
   * quand un champ coché est vide ou hors de 1 à 5 — le serveur le refuserait.
   */
  private readonly chosenCopies = computed((): ProductionDossierCopies | null => {
    const chosen: Partial<Record<ProductionDossierPart, number>> = {};
    for (const part of this.availableParts()) {
      if (!this.parts().has(part)) continue;
      const count = this.copies()[part];
      if (!isCopyCount(count)) {
        return null;
      }
      if (count !== this.house()[part]) chosen[part] = count;
    }
    return chosen;
  });

  protected toggleGroup(group: string, checked: boolean): void {
    this.groups.update((groups) => toggled(groups, group, checked));
  }

  protected toggleOrder(orderId: string, checked: boolean): void {
    this.chosen.update((chosen) => toggled(chosen, orderId, checked));
  }

  /** La case maître : coche ou décoche toutes les commandes, recherche ou pas. */
  protected toggleAllOrders(checked: boolean): void {
    this.chosen.set(new Set(checked ? this.orders().map((order) => order.orderId) : []));
  }

  protected selectMode(key: string): void {
    if (key === 'list' || key === 'since') {
      this.ordersMode.set(key);
    }
  }

  protected async print(): Promise<void> {
    if (this.printing() || !this.ready()) return;
    this.printing.set(true);
    this.error.set(null);
    this.blockedUrl.set(null);
    try {
      if (this.arrested()) {
        await this.printFrozen();
      } else {
        await this.printProvisional();
      }
    } finally {
      this.printing.set(false);
    }
  }

  protected cancel(): void {
    this.panel.close();
  }

  /** Un numéro tiré, son PDF ouvert, puis la fenêtre relue (le nouveau #). */
  private async printProvisional(): Promise<void> {
    const date = this.data().date;
    const payload = this.payload();
    const subject = `${date}:${JSON.stringify(payload)}`;
    let id: string;
    try {
      id = await this.api.drawProvisional(date, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
    } catch (caught) {
      this.error.set(serverMessageOf(caught));
      return;
    }
    try {
      this.present(await this.api.provisionalPdf(date, id));
    } catch {
      this.error.set(
        'L’impression est tirée, mais son PDF n’a pas pu être téléchargé. Vérifiez la connexion et réessayez.',
      );
    }
    await this.load();
  }

  private async printFrozen(): Promise<void> {
    try {
      this.present(await this.api.frozenPdf(this.data().date, this.frozenSelection()));
    } catch (caught) {
      // Un refus (BL encore en création) arrive en `Blob` : son message s'y lit.
      this.error.set(await blobRefusalMessage(caught));
    }
  }

  private present(pdf: Blob): void {
    this.blockedUrl.set(this.data().present(pdf));
  }

  private payload(): ProvisionalPrintPayload {
    return {
      parts: this.availableParts().filter((part) => this.parts().has(part)),
      groups: this.allGroups() ? 'all' : this.checkedGroups(),
      orders: this.ordersChoice(),
      ...this.copiesParam(),
      ...this.layoutParam(),
    };
  }

  /** Rien quand le tirage suit le réglage de la maison. */
  private layoutParam(): { readonly layout?: DossierPublicPickupLayout } {
    const layout = this.pickupLayout();
    return layout === 'house' ? {} : { layout };
  }

  /** Rien quand tout est au défaut : le corps et l'URL restent ceux d'avant. */
  private copiesParam(): { readonly copies?: ProductionDossierCopies } {
    const copies = this.chosenCopies() ?? {};
    return Object.keys(copies).length > 0 ? { copies } : {};
  }

  private ordersChoice(): ProvisionalPrintOrders {
    const run = this.sinceRun();
    if (this.ordersMode() === 'since') {
      return run === null ? { kind: 'all' } : { kind: 'since', run };
    }
    return this.allChosen() ? { kind: 'all' } : { kind: 'chosen', orderIds: this.checkedOrders() };
  }

  /** Après l'arrêt : seul ce qui s'écarte des réglages part en paramètre ; rien → le dossier archivé. */
  private frozenSelection(): FrozenDossierSelection {
    const options = this.options();
    const house = options === null ? [] : housePartsOf(options);
    const parts = this.availableParts().filter((part) => this.parts().has(part));
    const asHouse = parts.length === house.length && parts.every((part) => house.includes(part));
    return {
      ...(asHouse ? {} : { parts }),
      ...(this.allGroups() ? {} : { groups: this.checkedGroups() }),
      ...(this.ordersMode() === 'list' && !this.allChosen()
        ? { orders: this.checkedOrders() }
        : {}),
      ...this.copiesParam(),
      ...this.layoutParam(),
    };
  }

  /** Dans l'ordre du dossier, pas dans l'ordre des clics. */
  private checkedGroups(): string[] {
    return this.groupNames().filter((group) => this.groups().has(group));
  }

  private checkedOrders(): string[] {
    return this.orders()
      .map((order) => order.orderId)
      .filter((orderId) => this.chosen().has(orderId));
  }
}

function toggled<T>(set: ReadonlySet<T>, value: T, checked: boolean): ReadonlySet<T> {
  const next = new Set(set);
  if (checked) {
    next.add(value);
  } else {
    next.delete(value);
  }
  return next;
}

/** Insensible à la casse et aux accents : « cafe » trouve « Café des Halles ». */
function normalized(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}
