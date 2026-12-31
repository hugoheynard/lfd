import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import type {
  MoveSeatingGuestPayload,
  PlaceSeatingBookingsPayload,
  SeatingCelebrationView,
  SeatingPartyRequestView,
  SeatingPlanView,
} from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldPanelHostService,
  FoldSearchComponent,
  FoldViewToggleComponent,
} from "fold-ng";

import { keepFocus } from "../focus/keep-focus";
import { GatherPanel, type GatherPanelData } from "../gather-panel/gather-panel";
import {
  GuestMovePanel,
  type GuestMovePanelData,
  type GuestSpot,
} from "../guest-move-panel/guest-move-panel";
import type { DropTarget } from "../model/drop-target";
import { followUpOf, namesLabel } from "../model/party-requests";
import {
  celebrationTableOf,
  guestCountLabel,
  guestName,
  isPlaced,
  searchBookings,
  missingSeats,
  moversOf,
  needsSeveralTables,
  occupantsOf,
  openSeatIn,
  openSeatsOf,
  type PlacementUnit,
  seatCountLabel,
  tableChoicesFor,
  tablesLabel,
  unitsOf,
} from "../model/placement";
import { celebrationBadge } from "../model/service-sheet";
import { PartyRequests, type RequestDecision } from "../party-requests/party-requests";
import { type ChosenPlace, PlacePanel, type PlacePanelData } from "../place-panel/place-panel";
import type { PointerSpot } from "../pointer-drag/pointer-drag";
import { type FloorLabels, type GuestDrop, SeatingFloor } from "../seating-floor/seating-floor";
import { TableSeats } from "../table-seats/table-seats";
import { type SeatingDrag, UnitCard } from "../unit-card/unit-card";

export interface PartyLock {
  readonly partyId: string;
  readonly locked: boolean;
}

export interface PartyDetachment {
  readonly partyId: string;
  readonly bookingRef: string;
}

type Side = "waiting" | "placed";

/**
 * **Placer les convives** : à gauche les réservations, à droite la salle. Chaque
 * geste remonte à l'hôte, qui l'envoie et rend le plan relu ; rien ne bouge ici
 * avant. Pendant l'envoi (`busy`), aucun second geste ne part.
 */
@Component({
  selector: "lfd-seating-board",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldSearchComponent,
    FoldViewToggleComponent,
    PartyRequests,
    SeatingFloor,
    TableSeats,
    UnitCard,
  ],
  templateUrl: "./seating-board.html",
  styleUrl: "./seating-board.scss",
})
export class SeatingBoard {
  private readonly panels = inject(FoldPanelHostService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly plan = input.required<SeatingPlanView>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly placed = output<PlaceSeatingBookingsPayload>();
  readonly guestMoved = output<MoveSeatingGuestPayload>();
  readonly released = output<readonly string[]>();
  readonly gathered = output<readonly string[]>();
  readonly lockChanged = output<PartyLock>();
  readonly detached = output<PartyDetachment>();
  readonly requestDecided = output<RequestDecision>();

  private readonly floor = viewChild.required(SeatingFloor);

  readonly term = signal("");
  readonly side = signal<Side>("waiting");
  protected readonly labels = signal<FloorLabels>("initials");
  protected readonly labelOptions = [
    { value: "initials", label: "Initiales" },
    { value: "names", label: "Noms" },
  ];
  protected readonly tableId = signal<string | null>(null);
  /** L'étiquette qui suit le pointeur pendant un glisser. */
  protected readonly carried = signal<(PointerSpot & { readonly name: string }) | null>(null);
  /** La réservation du dernier geste : le focus y revient. */
  private lastRef: string | null = null;
  /** Le dernier geste a tranché une demande : le focus va à la suite de celle-ci. */
  private lastWasDecision = false;
  private readonly accepted = signal<SeatingPartyRequestView | null>(null);

  protected readonly canAct = computed(() => this.editable() && !this.busy());
  protected readonly tables = computed(() =>
    this.plan().tables.map((table) => ({ ...table, key: table.id })),
  );
  protected readonly occupants = computed(() => occupantsOf(this.plan()));
  protected readonly table = computed(
    () => this.plan().tables.find(({ id }) => id === this.tableId()) ?? null,
  );

  protected readonly celebrationByBooking = computed(
    () => new Map(this.plan().celebrations.map((held) => [held.bookingRef, held])),
  );
  /** À la table du fêté, sinon à la première de sa réservation. */
  private readonly celebrationsByTable = computed(() => {
    const byTable = new Map<string, readonly SeatingCelebrationView[]>();
    for (const booking of this.plan().bookings) {
      const held = this.celebrationByBooking().get(booking.ref);
      const id = held && celebrationTableOf(this.plan(), booking, held.guestRef);
      if (held && id) {
        byTable.set(id, [...(byTable.get(id) ?? []), held]);
      }
    }
    return byTable;
  });
  protected readonly celebrating = computed(
    () =>
      new Map(
        [...this.celebrationsByTable()].map(
          ([id, held]) => [id, held.map(celebrationBadge).join(", ")] as const,
        ),
      ),
  );
  protected readonly tableCelebrations = computed(
    () => this.celebrationsByTable().get(this.tableId() ?? "") ?? [],
  );

  private readonly units = computed(() => unitsOf(this.plan()));
  private readonly waiting = computed(() => this.units().filter((unit) => !isPlaced(unit)));
  protected readonly sideOptions = computed(() => [
    { value: "waiting", label: `À placer (${this.waiting().length})` },
    { value: "placed", label: `Placées (${this.units().length - this.waiting().length})` },
  ]);
  protected readonly shown = computed<readonly PlacementUnit[]>(() => {
    const units =
      this.side() === "waiting" ? this.waiting() : this.units().filter((unit) => isPlaced(unit));
    return searchBookings(units, this.term(), ({ bookings }) => bookings);
  });
  protected readonly empty = computed(() => {
    if (this.units().length === 0) {
      return {
        title: "Aucun convive à table",
        subtitle: "Personne n’a encore réservé une place à table.",
      };
    }
    if (this.term().trim() !== "") {
      return { title: "Aucune réservation à ce nom", subtitle: "Vérifiez aussi l’autre liste." };
    }
    return this.side() === "waiting"
      ? { title: "Tout le monde est placé", subtitle: "Vous pouvez encore déplacer quelqu’un." }
      : { title: "Personne n’est encore placé", subtitle: "" };
  });

  protected readonly summary = computed(() => {
    const { seatedCount, guestCount, capacity, spaces } = this.plan();
    const held = spaces.length > 1 ? "Les espaces ont" : "L’espace a";
    return `${seatedCount} sur ${guestCountLabel(guestCount)} à leur place. ${held} ${seatCountLabel(capacity)}.`;
  });
  protected readonly gap = computed(() => {
    const missing = missingSeats(this.plan());
    return missing === 0 ? null : seatCountLabel(missing);
  });
  protected readonly scattered = computed(() => {
    const units = this.units().filter((unit) => unit.scattered);
    return units.length === 0
      ? null
      : units.map(
          ({ bookings, tableNumbers }) =>
            `${bookings.map(({ name }) => name).join(", ")} (${tablesLabel(tableNumbers)})`,
        );
  });

  /** Une demande acceptée ne déplace personne : on propose de placer, tout de suite après. */
  protected readonly followUp = computed(() => {
    const request = this.accepted();
    // Encore là après la relecture : le serveur a refusé.
    if (request === null || this.plan().requests.some(({ id }) => id === request.id)) {
      return null;
    }
    const next = followUpOf(this.plan(), request);
    return next === null
      ? null
      : {
          ...next,
          title: `${namesLabel([request.bookingName, request.targetBookingName])} sont réunis. Personne n’a changé de place.`,
          action: `${next.moves ? "Déplacer" : "Placer"} ${namesLabel(next.names)}…`,
        };
  });

  constructor() {
    keepFocus(
      this.busy,
      () =>
        (this.lastWasDecision
          ? (this.elementOf("[data-follow-up]") ?? this.elementOf("[data-accept]"))
          : this.lastCard()) ?? this.elementOf("[data-list]"),
    );
  }

  protected decide(decision: RequestDecision): void {
    const request = this.plan().requests.find(({ id }) => id === decision.requestId);
    if (this.canAct() && request !== undefined) {
      this.lastWasDecision = true;
      this.accepted.set(decision.accepted ? request : null);
      this.requestDecided.emit(decision);
    }
  }

  /** La carte du dernier geste, si elle est encore dans la liste. */
  private lastCard(): HTMLElement | null {
    const cards = this.host.nativeElement.querySelectorAll<HTMLElement>("[data-booking]");
    const card = [...cards].find(({ dataset }) => dataset["booking"] === this.lastRef);
    return card?.querySelector<HTMLElement>("[data-guests]") ?? null;
  }

  private elementOf(selector: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  protected showSide(value: string): void {
    this.side.set(value === "placed" ? "placed" : "waiting");
  }

  protected showLabels(value: string): void {
    this.labels.set(value === "names" ? "names" : "initials");
  }

  /** Le pointeur porte une réservation ou un convive : la salle dit ce qu'il vise. */
  carry({ load, spot, dropped }: SeatingDrag): void {
    if (!dropped || spot === null) {
      this.floor().aimAt(spot);
      this.carried.set(spot === null ? null : { ...spot, name: load.name });
      return;
    }
    const target = this.floor().targetAt(spot);
    this.floor().aimAt(null);
    this.carried.set(null);
    if (target === null) {
      return;
    }
    if (load.kind === "guest") {
      this.moveGuest({ guestRef: load.guestRef, ...target });
    } else {
      this.dropBookings(load.bookingRefs, target);
    }
  }

  private dropBookings(
    bookingRefs: readonly string[],
    { tableKey, sectionNumber }: DropTarget,
  ): void {
    if (needsSeveralTables(this.plan(), bookingRefs, tableKey)) {
      void this.askTables(bookingRefs, [tableKey]);
    } else {
      this.place(bookingRefs, { tableIds: [tableKey], sectionNumber });
    }
  }

  /** « Placer à… », ou un dépôt qui demande plusieurs tables. */
  async askTables(
    bookingRefs: readonly string[],
    preselected: readonly string[] = [],
  ): Promise<void> {
    if (!this.canAct()) {
      return;
    }
    const movers = moversOf(this.plan(), bookingRefs);
    const { closed } = this.panels.open<PlacePanelData, ChosenPlace>(PlacePanel, {
      data: {
        title: `Placer ${movers.map(({ name }) => name).join(", ")}`,
        guestCount: movers.reduce((sum, { guests }) => sum + guests.length, 0),
        choices: tableChoicesFor(this.plan(), movers),
        preselected,
      },
    });
    const place = await closed;
    if (place !== undefined) {
      this.place(bookingRefs, place);
    }
  }

  private place(bookingRefs: readonly string[], place: ChosenPlace): void {
    if (this.canAct()) {
      this.remember(bookingRefs);
      this.placed.emit({ bookingRefs, ...place });
    }
  }

  async askSeat(guestRef: string): Promise<void> {
    const booking = this.plan().bookings.find(({ guests }) =>
      guests.some(({ ref }) => ref === guestRef),
    );
    const guest = booking?.guests.find(({ ref }) => ref === guestRef);
    if (!this.canAct() || booking === undefined || guest === undefined) {
      return;
    }
    const { closed } = this.panels.open<GuestMovePanelData, GuestSpot>(GuestMovePanel, {
      data: {
        name: guestName(guest, booking),
        tables: [...this.plan().tables]
          .sort((a, b) => a.number - b.number)
          .map((table) => ({
            id: table.id,
            number: table.number,
            openSeats: openSeatsOf(table),
          }))
          .filter(({ openSeats }) => openSeats.length > 0),
      },
    });
    const spot = await closed;
    if (spot !== undefined) {
      this.sendGuest({ guestRef, ...spot });
    }
  }

  /** Déposé sur une partie plutôt que sur une chaise : la première libre de cette partie. */
  protected moveGuest({ guestRef, tableKey, seatNumber, sectionNumber }: GuestDrop): void {
    const table = this.plan().tables.find(({ id }) => id === tableKey);
    const seat = seatNumber ?? openSeatIn(table, sectionNumber);
    this.sendGuest({ guestRef, tableId: tableKey, seatNumber: seat });
  }

  private sendGuest(payload: MoveSeatingGuestPayload): void {
    if (this.canAct()) {
      const booking = this.plan().bookings.find(({ guests }) =>
        guests.some(({ ref }) => ref === payload.guestRef),
      );
      this.remember(booking === undefined ? [] : [booking.ref]);
      this.guestMoved.emit(payload);
    }
  }

  async askGathering(bookingRef: string): Promise<void> {
    const { bookings } = this.plan();
    const booking = bookings.find(({ ref }) => ref === bookingRef);
    if (!this.canAct() || booking === undefined) {
      return;
    }
    const { closed } = this.panels.open<GatherPanelData, readonly string[]>(GatherPanel, {
      data: {
        booking,
        candidates: bookings.filter(
          ({ ref, partyId }) =>
            ref !== bookingRef && (partyId === null || partyId !== booking.partyId),
        ),
      },
    });
    const others = await closed;
    if (others !== undefined && this.canAct()) {
      this.remember([bookingRef]);
      this.gathered.emit([bookingRef, ...others]);
    }
  }

  protected release(bookingRefs: readonly string[]): void {
    if (this.canAct()) {
      this.remember(bookingRefs);
      this.released.emit(bookingRefs);
    }
  }

  protected lock({ partyId, bookings }: PlacementUnit, locked: boolean): void {
    if (this.canAct() && partyId !== null) {
      this.remember(bookings.map(({ ref }) => ref));
      this.lockChanged.emit({ partyId, locked });
    }
  }

  protected detach({ partyId }: PlacementUnit, bookingRef: string): void {
    if (this.canAct() && partyId !== null) {
      this.remember([bookingRef]);
      this.detached.emit({ partyId, bookingRef });
    }
  }

  private remember([first]: readonly string[]): void {
    this.lastRef = first ?? null;
    this.lastWasDecision = false;
    this.accepted.set(null);
  }
}
