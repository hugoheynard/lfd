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
import type { FulfillmentMethod, FulfillmentWindow } from '@lfd/contracts';
import {
  FOLD_INLINE_CONFIRM_DEFAULT_LABELS,
  FOLD_INLINE_CONFIRM_LABELS,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDangerZoneComponent,
  type FoldInlineConfirmLabels,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';

import { ClientAddresses } from '../../client-addresses.service';
import { plannerCopy } from '../../copy/screens/planner.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { formatWindow } from '../../format-hour';
import { dialogSide } from '../../panel-side';
import { ServicePoints } from '../../shop/pickup-points.store';
import { PublicSlots } from '../../shop/public-slots.gateway';
import type { PlannerChoice } from '../planner-cards';
import { postalOf, samePlace, windowKey, type PlannerRouting } from '../planner-grid';
import { bookWindows, pickupWindows } from '../planner-slots';

/** Ce que la page confie au dialogue d'une commande. */
export interface PlannerOrderDialogData {
  /** Le jour de la commande : on y lit les créneaux publiés d'un point. */
  readonly day: string;
  /** Le mode et l'heure de la commande, ou ce qui la préremplit. */
  readonly routing: PlannerRouting | null;
  readonly window: FulfillmentWindow | null;
  /** Les créneaux des AUTRES commandes de ce jour : le serveur n'en tient qu'une par créneau. */
  readonly taken: readonly FulfillmentWindow[];
  /**
   * Supprimer cette commande, pour une commande encore écrivable ; `null`
   * sinon. Rend la phrase du refus du serveur, ou `null` si c'est fait.
   */
  readonly remove: (() => Promise<string | null>) | null;
}

/** Les mots de la confirmation en ligne de la suppression (fold parle anglais par défaut). */
function removeConfirmLabels(): FoldInlineConfirmLabels {
  const copy = screenCopy('planner', plannerCopy)();
  return {
    ...FOLD_INLINE_CONFIRM_DEFAULT_LABELS,
    confirm: copy.removeConfirm,
    cancel: copy.cancel,
    cancelAria: copy.cancel,
    busy: copy.removeBusy,
    group: copy.removeGroup,
  };
}

/**
 * **Le mode et l'heure d'une commande** du planificateur — retrait à un point
 * ou livraison à une adresse du carnet, puis un créneau de ce lieu (décidé par
 * Hugo le 2026-12-06 : chaque commande porte les siens, choisis dans la page,
 * sans renvoi à la boutique).
 *
 * Les lieux sont ceux que la boutique propose déjà : les points de
 * `ServicePoints`, les adresses de `ClientAddresses` ; les créneaux, ceux du
 * carnet pour une adresse, ceux publiés par le point ce jour-là pour un
 * retrait. Un créneau déjà pris par une autre commande du jour est refusé ici.
 *
 * Le dialogue ne fait que choisir : il rend le choix, la page l'applique.
 */
@Component({
  selector: 'app-planner-order-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: FOLD_INLINE_CONFIRM_LABELS, useFactory: removeConfirmLabels }],
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDangerZoneComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './planner-order-dialog.html',
  styleUrl: './planner-order-dialog.scss',
})
export class PlannerOrderDialog {
  /** Une saisie : dialogue centré au bureau, feuille du bas en pile (`dialogSide()`). */
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  static open(
    panels: FoldPanelHostService,
    data: PlannerOrderDialogData,
  ): FoldPanelRef<PlannerChoice> {
    return panels.open<PlannerOrderDialogData, PlannerChoice>(PlannerOrderDialog, {
      side: dialogSide(),
      data,
    });
  }

  readonly data = input.required<PlannerOrderDialogData>();

  protected readonly copy = screenCopy('planner', plannerCopy);
  private readonly points = inject(ServicePoints);
  private readonly addresses = inject(ClientAddresses);
  private readonly publicSlots = inject(PublicSlots);
  private readonly ref = inject(FoldPanelRef);

  protected readonly method = signal<FulfillmentMethod>('pickup');
  /** Le point de retrait, ou l'adresse du carnet, selon le mode. */
  protected readonly placeId = signal<string | null>(null);
  protected readonly window = signal<string | null>(null);

  private readonly pickupWindowList = signal<readonly FulfillmentWindow[]>([]);
  protected readonly windowsLoading = signal(false);
  /** Le refus du serveur à la suppression : il reste ici, le dialogue ouvert. */
  protected readonly removeRefusal = signal<string | null>(null);
  private asked = 0;

  protected readonly methods = computed(() => {
    const copy = this.copy();
    return [
      { value: 'pickup' as const, label: copy.methodPickup },
      { value: 'delivery' as const, label: copy.methodDelivery },
    ];
  });

  protected readonly places = computed(() =>
    this.method() === 'pickup'
      ? this.points.pickups().map((point) => ({ value: point.id, label: point.label }))
      : this.addresses.deliveries().map((address) => ({
          value: address.id,
          label: address.label === '' ? `${address.ligne1}, ${address.ville}` : address.label,
        })),
  );

  /** Les créneaux du lieu choisi. */
  protected readonly candidates = computed<readonly FulfillmentWindow[]>(() => {
    const id = this.placeId();
    if (id === null) {
      return [];
    }
    if (this.method() === 'pickup') {
      return this.pickupWindowList();
    }
    const address = this.addresses.deliveries().find((entry) => entry.id === id);
    return address === undefined ? [] : bookWindows(address);
  });

  protected readonly windowOptions = computed(() => {
    const before = this.copy().before;
    return this.candidates().map((window) => ({
      value: windowKey(window),
      label: formatWindow(window.start, window.end, before),
    }));
  });

  private readonly chosenWindow = computed<FulfillmentWindow | null>(() => {
    const key = this.window();
    return this.candidates().find((window) => windowKey(window) === key) ?? null;
  });

  /** Une autre commande de ce jour a déjà ce créneau. */
  protected readonly taken = computed(() => {
    const window = this.chosenWindow();
    return (
      window !== null && this.data().taken.some((other) => windowKey(other) === windowKey(window))
    );
  });

  /** Le choix que le dialogue rendrait, s'il est complet. */
  private readonly result = computed<PlannerChoice | null>(() => {
    const window = this.chosenWindow();
    const routing = this.routing();
    return window === null || routing === null ? null : { window, routing };
  });

  protected readonly canConfirm = computed(() => {
    const result = this.result();
    if (result === null || this.taken()) {
      return false;
    }
    const { routing, window } = this.data();
    return routing === null || window === null || !sameChoice({ routing, window }, result);
  });

  constructor() {
    void this.points.hydrate();
    effect(() => {
      const data = this.data();
      untracked(() => this.prefill(data));
    });
    // Les créneaux publiés d'un point se relisent à chaque point choisi.
    effect(() => {
      const method = this.method();
      const id = this.placeId();
      const day = this.data().day;
      untracked(() => void this.loadPickupWindows(method, id, day));
    });
  }

  protected chooseMethod(method: FulfillmentMethod): void {
    if (method !== this.method()) {
      this.method.set(method);
      this.placeId.set(null);
    }
  }

  protected confirm(): void {
    const result = this.result();
    if (result !== null && this.canConfirm()) {
      this.ref.close(result);
    }
  }

  protected async remove(): Promise<void> {
    const remove = this.data().remove;
    if (remove === null) {
      return;
    }
    this.removeRefusal.set(null);
    const refusal = await remove();
    if (refusal === null) {
      this.ref.close();
    } else {
      this.removeRefusal.set(refusal);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  private routing(): PlannerRouting | null {
    const id = this.placeId();
    if (id === null) {
      return null;
    }
    if (this.method() === 'pickup') {
      return { method: 'pickup', deliveryAddress: null, pickupAddressId: id };
    }
    const address = this.addresses.deliveries().find((entry) => entry.id === id);
    return address === undefined
      ? null
      : { method: 'delivery', deliveryAddress: postalOf(address), pickupAddressId: null };
  }

  /** Le mode, le lieu et l'heure de la commande, ou ce qui la préremplit. */
  private prefill(data: PlannerOrderDialogData): void {
    if (data.window !== null) {
      this.window.set(windowKey(data.window));
    }
    const routing = data.routing;
    if (routing === null) {
      return;
    }
    this.method.set(routing.method);
    if (routing.method === 'pickup') {
      this.placeId.set(routing.pickupAddressId);
      return;
    }
    const postal = routing.deliveryAddress;
    const address =
      postal === null
        ? undefined
        : this.addresses.deliveries().find((entry) => samePlace(entry, postal));
    this.placeId.set(address?.id ?? null);
  }

  private async loadPickupWindows(
    method: FulfillmentMethod,
    id: string | null,
    day: string,
  ): Promise<void> {
    const ask = ++this.asked;
    if (method !== 'pickup' || id === null) {
      this.pickupWindowList.set([]);
      this.windowsLoading.set(false);
      return;
    }
    this.windowsLoading.set(true);
    const slots = await this.publicSlots.forDay(id, day);
    if (ask === this.asked) {
      this.pickupWindowList.set(pickupWindows(slots));
      this.windowsLoading.set(false);
    }
  }
}

function sameChoice(a: PlannerChoice, b: PlannerChoice): boolean {
  const ra = a.routing;
  const rb = b.routing;
  if (windowKey(a.window) !== windowKey(b.window) || ra.method !== rb.method) {
    return false;
  }
  if (ra.deliveryAddress === null || rb.deliveryAddress === null) {
    return ra.deliveryAddress === rb.deliveryAddress && ra.pickupAddressId === rb.pickupAddressId;
  }
  return samePlace(ra.deliveryAddress, rb.deliveryAddress);
}
