import type { Buffer } from "node:buffer";

import type { ClientNote } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { BrandLogoSource } from "../../../../platform/brand/brand-logo.source.js";
import { OrderNotFoundError } from "../../../orders/domain/errors/order-errors.js";
import { type OwnedOrder, OrderReader } from "../../../orders/domain/ports/order.reader.js";
import { clientSheetOf } from "../../../orders/domain/services/order-sheet.js";
import {
  NoOrderSubstitutions,
  OrderSubstitutionsReader,
  type OrderSubstitution,
} from "../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import {
  NoOrderSupplementLinks,
  OrderSupplementLinksReader,
  type OrderSupplementLinkRecord,
} from "../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import type { DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import { DeliveryNoteNotFoundError } from "../../domain/errors/delivery-note-errors.js";
import { DeliveryNoteReader } from "../../domain/ports/delivery-note.reader.js";
import { DeliveryNoteDiscountPartsReader } from "../../domain/ports/delivery-note-discount-parts.reader.js";
import type { DeliveryNoteArt } from "../../domain/services/delivery-note-pdf-parts.js";
import {
  NoOrderCorrections,
  OrderCorrectionsReader,
  type OrderCorrectionRecord,
} from "../../domain/ports/order-corrections.reader.js";
import {
  noteAdjustmentHeadingOf,
  type NoteAdjustmentHeading,
} from "../../domain/services/note-adjustment-heading.js";
import {
  linePriceMentionsOf,
  withPriceMentions,
  type LinePriceMentions,
} from "../../domain/services/note-price-mentions.js";
import type { RenderedClientNote } from "../../domain/services/rendered-client-note.js";
import {
  replacingCeilingOf,
  replacingOf,
  substitutedOnNote,
  type ReplacingMention,
} from "../../domain/services/substitution-mentions.js";
import {
  undeliveredOf,
  type OrderedLine,
  type UndeliveredLine,
} from "../../domain/services/undelivered-lines.js";
import {
  clientNoteOf,
  type DeliveryNoteOrderBilling,
  type DeliveryNoteOrderHead,
  type NoteDiscountPartView,
} from "../../domain/services/delivery-note-sheet.js";

/** Un BL rendu, et le nom proposé au téléchargement. */
export interface DeliveryNotePdf {
  readonly bytes: Buffer;
  readonly fileName: string;
}

/** Ce que la commande donne au BL : sa tête, de quoi chiffrer, et le BL lui-même. */
export interface DeliveryNoteOnOrder {
  readonly owned: OwnedOrder;
  readonly head: DeliveryNoteOrderHead;
  readonly billing: DeliveryNoteOrderBilling;
  /** Ce que le BL dit du prix sous les lignes à geste commercial ; `[]` sans geste. */
  readonly priceMentions: readonly LinePriceMentions[];
}

/** Un bon à composer : sa commande et son numéro. */
export interface ClientNoteRef {
  readonly orderId: string;
  readonly number: string;
}

/**
 * Ce que la commande dit d'un BL — **lu par le bon de commande du client**
 * (`clientSheetOf`) plutôt que recomposé : le BL nomme le client, l'adresse et
 * le contact exactement comme le bon qu'il a reçu (plan E5a, § 1).
 */
export function orderPartsOf(owned: OwnedOrder): DeliveryNoteOnOrder {
  const sheet = clientSheetOf(owned.view, owned.billedCustomer, owned.buyerPhone, owned.revision);
  return {
    owned,
    head: {
      orderId: sheet.orderId,
      reference: sheet.reference,
      placedAt: sheet.placedAt,
      requestedFor: sheet.requestedFor,
      customer: sheet.customer,
      fulfillment: sheet.fulfillment,
      note: sheet.note,
      externalOrderNumber: sheet.externalOrderNumber,
    },
    billing: { variant: sheet.variant, customerPhone: sheet.customerPhone, money: sheet.money },
    priceMentions: linePriceMentionsOf(owned.view.lines),
  };
}

/** Le BL client chiffré d'un bon de cette commande, ses lignes à geste nommées. */
export function clientNoteOnOrder(
  state: DeliveryNoteState,
  order: DeliveryNoteOnOrder,
  parts: readonly NoteDiscountPartView[] | undefined,
): ClientNote {
  return withPriceMentions(
    clientNoteOf(state, order.head, order.billing, parts),
    order.priceMentions,
  );
}

/** Ce que le papier d'un bon dit sous son tableau. */
export interface NoteMentions {
  readonly undelivered: readonly UndeliveredLine[];
  readonly replacing: readonly ReplacingMention[];
  /** La remise de plafond du complément de remplacement, HT ; `null` sans remise. */
  readonly replacingCeilingCents: number | null;
  /** Ce que le bon dit d'un rattrapage, en tête ; `null` sans rattrapage. */
  readonly adjustmentHeading: NoteAdjustmentHeading | null;
}

/** Ce que les commandes et les bons publient des rattrapages de ces commandes. */
interface AdjustmentReadings {
  readonly substitutions: readonly OrderSubstitution[];
  readonly links: readonly OrderSupplementLinkRecord[];
  readonly corrections: readonly OrderCorrectionRecord[];
}

function mentionsOn(
  ordered: readonly OrderedLine[],
  notes: readonly DeliveryNoteState[],
  note: DeliveryNoteState,
  { substitutions, links, corrections }: AdjustmentReadings,
): NoteMentions {
  return {
    undelivered: undeliveredOf(ordered, notes, note, substitutedOnNote(substitutions, note)),
    replacing: replacingOf(substitutions, note),
    replacingCeilingCents: replacingCeilingOf(substitutions, note),
    adjustmentHeading: noteAdjustmentHeadingOf(note, links, corrections),
  };
}

/**
 * **Les lectures communes aux routes du BL** : la commande, ses BL, le logo.
 * Le mur n'est pas ici — chaque handler applique le sien sur la commande lue.
 */
@Injectable()
export class DeliveryNoteDocuments {
  constructor(
    private readonly orders: OrderReader,
    private readonly notes: DeliveryNoteReader,
    private readonly logo: BrandLogoSource,
    private readonly discountParts: DeliveryNoteDiscountPartsReader,
    // Les remplacements d'article (§ 35, partie 7) ; Nest injecte toujours
    // l'adaptateur des commandes, le défaut ne sert qu'à qui monte ce service
    // à la main sans remplacement à dire.
    private readonly substitutions: OrderSubstitutionsReader = new NoOrderSubstitutions(),
    // Les liens de complément et les corrections du livré, pour la tête d'un
    // rattrapage ; même défaut, pour la même raison.
    private readonly links: OrderSupplementLinksReader = new NoOrderSupplementLinks(),
    private readonly corrections: OrderCorrectionsReader = new NoOrderCorrections(),
  ) {}

  /**
   * **Ce que le papier d'un bon dit sous son tableau** : ce qui manque encore
   * (`undeliveredOf`) et, pour un remplacement d'article, par quoi l'article
   * manquant a été remplacé, ou ce que le bon d'un complément remplace.
   */
  async mentionsOf(
    ordered: readonly OrderedLine[],
    notes: readonly DeliveryNoteState[],
    note: DeliveryNoteState,
  ): Promise<NoteMentions> {
    return mentionsOn(ordered, notes, note, await this.adjustmentsOf([note.orderId]));
  }

  /** Les remplacements, les liens de complément et les corrections de ces commandes. */
  private async adjustmentsOf(orderIds: readonly string[]): Promise<AdjustmentReadings> {
    const substitutions = await this.substitutions.substitutionsOf(orderIds);
    const links = await this.links.linksOf(orderIds);
    const corrections = await this.corrections.correctionsOf(orderIds);
    return { substitutions, links, corrections };
  }

  /** Les parts par remise de ces bons, pour leur papier (plan des promotions, M4). */
  partsOf(
    noteIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly NoteDiscountPartView[]>> {
    return this.discountParts.partsOf(noteIds);
  }

  /** @throws {OrderNotFoundError} la commande n'existe pas. */
  async order(orderId: string): Promise<DeliveryNoteOnOrder> {
    const owned = await this.orders.findById(orderId);
    if (owned === null) {
      throw new OrderNotFoundError(orderId);
    }
    return orderPartsOf(owned);
  }

  listFor(orderId: string): Promise<readonly DeliveryNoteState[]> {
    return this.notes.listForOrder(orderId);
  }

  /** @throws {DeliveryNoteNotFoundError} la commande n'a pas de BL de ce numéro. */
  async note(orderId: string, number: string): Promise<DeliveryNoteState> {
    const found = (await this.notes.listForOrder(orderId)).find((n) => n.number === number);
    if (found === undefined) {
      throw new DeliveryNoteNotFoundError(orderId, number);
    }
    return found;
  }

  /**
   * **Le composeur du BL client** — un seul, lu par la route du PDF et par le
   * gardien des versions (`documentation/commandes/reliquat/reliquat.md`, § 7) : une version figée est
   * exactement le papier que la route aurait rendu à cet instant.
   *
   * @throws {OrderNotFoundError} @throws {DeliveryNoteNotFoundError}
   * @throws {DeliveryNoteWithoutTermsError} le BL n'a pas encore son en-tête.
   */
  async clientNote(orderId: string, number: string): Promise<RenderedClientNote> {
    const [rendered] = await this.clientNotes([{ orderId, number }]);
    if (rendered === undefined) {
      throw new DeliveryNoteNotFoundError(orderId, number);
    }
    return rendered;
  }

  /**
   * {@link clientNote} **par lot**, dans l'ordre demandé : une lecture des
   * commandes, une des bons, une des parts, quel que soit le nombre de bons.
   * L'arrêt du plan fige les BL de toutes ses commandes dans une transaction
   * contre une base distante, et dix allers-retours par commande l'annulaient.
   * Chaque bon se compose exactement comme un seul (`undeliveredOf`,
   * `clientNoteOf`) : un lot ne change pas le papier.
   *
   * @throws {OrderNotFoundError} @throws {DeliveryNoteNotFoundError}
   * @throws {DeliveryNoteWithoutTermsError} un bon n'a pas encore son en-tête.
   */
  async clientNotes(wanted: readonly ClientNoteRef[]): Promise<readonly RenderedClientNote[]> {
    if (wanted.length === 0) {
      return [];
    }
    const orderIds = [...new Set(wanted.map((ref) => ref.orderId))];
    const owned = await this.orders.findManyById(orderIds);
    const notes = await this.notes.listForOrders(orderIds);
    const states = wanted.map((ref) => this.stateOf(ref, owned, notes));
    const parts = await this.partsOf(states.map((state) => state.id));
    const adjustments = await this.adjustmentsOf(orderIds);
    return states.map((state) => {
      const order = orderPartsOf(this.ownedOf(state.orderId, owned));
      const ofOrder = notes.filter((note) => note.orderId === state.orderId);
      const { undelivered, replacing, replacingCeilingCents, adjustmentHeading } = mentionsOn(
        order.owned.view.lines,
        ofOrder,
        state,
        adjustments,
      );
      return {
        note: clientNoteOnOrder(state, order, parts.get(state.id)),
        undelivered,
        ...(replacing.length === 0 ? {} : { replacing }),
        ...(replacingCeilingCents === null ? {} : { replacingCeilingCents }),
        ...(adjustmentHeading === null ? {} : { adjustmentHeading }),
      };
    });
  }

  private stateOf(
    ref: ClientNoteRef,
    owned: ReadonlyMap<string, OwnedOrder>,
    notes: readonly DeliveryNoteState[],
  ): DeliveryNoteState {
    this.ownedOf(ref.orderId, owned);
    const state = notes.find((n) => n.orderId === ref.orderId && n.number === ref.number);
    if (state === undefined) {
      throw new DeliveryNoteNotFoundError(ref.orderId, ref.number);
    }
    return state;
  }

  private ownedOf(orderId: string, owned: ReadonlyMap<string, OwnedOrder>): OwnedOrder {
    const found = owned.get(orderId);
    if (found === undefined) {
      throw new OrderNotFoundError(orderId);
    }
    return found;
  }

  async art(): Promise<DeliveryNoteArt> {
    return { logo: await this.logo.load() };
  }
}
