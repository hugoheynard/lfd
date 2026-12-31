import type {
  BillingAddressPayload,
  CatalogItemView,
  DeliveryAddressView,
  OrderDraftPayload,
  OrderDraftView,
} from '@lfd/contracts';

import { firstSaleQuantityOf, pieceMultipleOf, saleStepOf } from '@lfd/b2b-ui/catalog';

import { requestedLineOf, type CartLine } from './cart.store';
import { NEW_ADDRESS, type DraftSnapshot, type PlannedColumnRef } from './draft.store';
import type { OrderEntryKind } from './immediate-pickup';

/**
 * La traduction entre **l'écran** et le **brouillon conservé**.
 *
 * Le serveur garde des faits, pas l'état de l'écran : l'adresse **retenue**, et
 * non « la troisième du carnet ». C'est ce qui permet de reprendre un brouillon
 * après qu'une adresse a été renommée, et ce qui évite de figer une mise en page
 * dans une table. Le prix de la traduction est ici, en deux fonctions pures.
 */

/** L'adresse livrée que le brouillon doit conserver — `null` en retrait. */
function deliveryAddressOf(
  draft: DraftSnapshot,
  addresses: readonly DeliveryAddressView[],
): BillingAddressPayload | null {
  if (draft.method !== 'delivery') {
    return null;
  }
  const chosen = addresses.find((entry) => entry.id === draft.addressId) ?? addresses[0];
  const source = draft.addressId === NEW_ADDRESS || chosen === undefined ? draft.address : chosen;
  if (source.ligne1.trim() === '') {
    return null;
  }
  return {
    label: '',
    ligne1: source.ligne1.trim(),
    ligne2: source.ligne2.trim(),
    codePostal: source.codePostal.trim(),
    ville: source.ville.trim(),
    pays: 'France',
  };
}

/**
 * Ce qu'on envoie au serveur : les lignes, les décisions qui les entourent, et
 * le Total HT affiché (`estimatedPretaxCents`, `null` sans estimation fiable —
 * cf. {@link draftPretaxOf}).
 */
export function draftPayloadOf(
  draft: DraftSnapshot,
  lines: readonly CartLine[],
  addresses: readonly DeliveryAddressView[],
  estimatedPretaxCents: number | null = null,
): OrderDraftPayload {
  return {
    buyerUserId: draft.buyerUserId,
    fulfillmentMethod: draft.method,
    pickupAddressId: draft.pickupId === '' ? null : draft.pickupId,
    deliveryAddress: deliveryAddressOf(draft, addresses),
    requestedDeliveryDate: draft.requestedDate === '' ? null : draft.requestedDate,
    // La tranche convenue voyage telle quelle : le brouillon garde un fait
    // arrêté, pas une requête que le serveur devrait encore interpréter.
    requestedWindow: draft.window,
    note: draft.note,
    settlement: draft.settlement,
    offerNature: draft.offerNature,
    offerNote: draft.offerNote,
    offerNotifiesCustomer: draft.offerNotifiesCustomer,
    offerDelivery: draft.offerDelivery,
    itemLimitOverrideReason: draft.itemLimitReason,
    // Des SKU et des quantités, **jamais de prix** : c'est le catalogue serveur
    // qui fera foi à la reprise comme à la passation. Seule exception, le Total
    // HT affiché, que rien ne relit sinon la liste des brouillons.
    lines: lines.map(requestedLineOf),
    estimatedPretaxCents,
    // Le `PUT` réécrit tout le payload : la commande planifiée reprise y
    // retourne à chaque enregistrement, sinon elle se perdrait.
    ...plannedColumnPayloadOf(draft.plannedColumn ?? null),
  };
}

/**
 * La commande planifiée reprise, pour le brouillon comme pour la passation :
 * la clé est omise pour une saisie ordinaire (ou détachée).
 */
export function plannedColumnPayloadOf(ref: PlannedColumnRef | null): {
  readonly plannedColumnId?: string;
} {
  return ref === null ? {} : { plannedColumnId: ref.id };
}

/**
 * Le Total HT à garder avec le brouillon : celui de l'estimation **de cette
 * saisie** (`ready`), et seulement quand la reprise pourra le retrouver — ni
 * prise sur la vitrine, immédiate ou à une heure dite (le brouillon ne garde
 * pas la nature de la saisie : il revient programmé), ni supplément de
 * retard (il tient à l'heure de l'enregistrement). Sinon `null`, jamais un
 * montant d'une saisie précédente.
 */
export function draftPretaxOf(
  amounts: { readonly pretaxCents: number; readonly lateFeeCents: number } | null,
  ready: boolean,
  entry: OrderEntryKind,
): number | null {
  if (!ready || entry !== 'scheduled' || amounts === null || amounts.lateFeeCents > 0) {
    return null;
  }
  return amounts.pretaxCents;
}

/**
 * Les décisions d'un brouillon relu, remises dans la forme de l'écran.
 *
 * L'adresse conservée est **rapprochée du carnet** par sa rue et son code postal :
 * si elle s'y trouve encore, on rouvre sur cette entrée ; sinon on rouvre la
 * saisie, garnie. Rapprocher par identifiant aurait perdu l'adresse le jour où
 * la fiche la remplace.
 */
export function draftSnapshotOf(
  view: OrderDraftView,
  addresses: readonly DeliveryAddressView[],
): DraftSnapshot {
  const kept = view.deliveryAddress;
  const known =
    kept === null
      ? undefined
      : addresses.find(
          (entry) =>
            entry.ligne1.trim() === kept.ligne1.trim() &&
            entry.codePostal.trim() === kept.codePostal.trim(),
        );
  return {
    buyerUserId: view.buyerUserId,
    method: view.fulfillmentMethod,
    pickupId: view.pickupAddressId ?? '',
    addressId: kept === null ? '' : (known?.id ?? NEW_ADDRESS),
    address: {
      ligne1: kept?.ligne1 ?? '',
      ligne2: kept?.ligne2 ?? '',
      codePostal: kept?.codePostal ?? '',
      ville: kept?.ville ?? '',
    },
    // Une adresse déjà au carnet n'a pas à y retourner ; une adresse dictée qu'on
    // avait choisi d'y mettre y est déjà, puisque la commande n'est pas passée…
    // mais elle ne l'est pas non plus. On repart donc décoché : c'est un geste
    // explicite, et le brouillon ne doit pas le prendre à la place de l'humain.
    keepAddress: false,
    window: view.requestedWindow,
    requestedDate: view.requestedDeliveryDate ?? '',
    note: view.note,
    settlement: view.settlement,
    offerNature: view.offerNature,
    offerNote: view.offerNote,
    offerNotifiesCustomer: view.offerNotifiesCustomer,
    // Une API d'avant ne la rend pas : la livraison n'est alors pas offerte.
    offerDelivery: view.offerDelivery ?? false,
    itemLimitReason: view.itemLimitOverrideReason,
    // Une reprise de commande planifiée garde sa colonne ; son jour est celui
    // du brouillon que le serveur a créé, celui de la colonne.
    ...(view.plannedColumnId === undefined
      ? {}
      : {
          plannedColumn: {
            id: view.plannedColumnId,
            day: view.requestedDeliveryDate ?? '',
          },
        }),
  };
}

/** Les lignes d'un brouillon, **re-résolues au catalogue du jour**. */
export interface RestoredLines {
  readonly lines: readonly CartLine[];
  /** Les SKU que le catalogue ne connaît plus — l'écran le dit, il ne l'invente pas. */
  readonly dropped: readonly string[];
}

/**
 * Reconstitue le panier d'un brouillon.
 *
 * Les prix et les noms viennent du **catalogue d'aujourd'hui**, pas du brouillon :
 * une saisie mise de côté la semaine dernière ne doit pas rouvrir sur un tarif
 * périmé qu'on annoncerait au téléphone. Un SKU disparu est **retiré** et signalé
 * — le garder sans prix donnerait un panier qu'on ne peut pas valider sans
 * comprendre pourquoi.
 */
export function restoreLines(
  view: Pick<OrderDraftView, 'lines'>,
  catalogue: readonly CatalogItemView[],
): RestoredLines {
  const byId = new Map(catalogue.map((item) => [item.sku, item]));
  const lines: CartLine[] = [];
  const dropped: string[] = [];
  for (const line of view.lines) {
    const item = byId.get(line.sku);
    if (item === undefined) {
      dropped.push(line.sku);
      continue;
    }
    lines.push({
      sku: item.sku,
      name: item.name,
      unitPriceMillicents: item.unitPriceMillicents,
      quantity: line.quantity,
      ...saleTermsOf(item),
      // Les options mises de côté reviennent ; celles que le client ne se
      // voit plus proposer tombent quand ses groupes arrivent (`offerOptions`).
      ...(line.optionChoices === undefined || line.optionChoices.length === 0
        ? {}
        : { optionChoices: line.optionChoices }),
    });
  }
  return { lines, dropped };
}

/**
 * L'unité, le pas et le minimum d'un article au poids, lus au catalogue du
 * jour (P5) ; pour une pièce, son seul multiple de commande — pas et plancher,
 * que le serveur tient pour l'équipe (`plan-multiple-de-commande.md`, Q5) —
 * mais pas son minimum : l'équipe n'y est pas tenue (décidé par Hugo le
 * 2026-11-23).
 */
export function saleTermsOf(
  item: CatalogItemView,
): Pick<CartLine, 'saleUnit' | 'step' | 'minimum'> {
  const step = saleStepOf(item);
  const minimum = firstSaleQuantityOf(item);
  if (item.saleUnit !== 'weight') {
    const multiple = pieceMultipleOf(item);
    return multiple === null ? {} : { step: multiple, minimum: multiple };
  }
  return {
    saleUnit: 'weight',
    ...(step === null ? {} : { step }),
    ...(minimum === null ? {} : { minimum }),
  };
}

/** Ce que la saisie sait de son prix au moment d'enregistrer. */
export interface PretaxContext {
  /** L'estimation affichée répond-elle à la saisie en cours ? */
  readonly ready: boolean;
  readonly amounts: { readonly pretaxCents: number; readonly lateFeeCents: number } | null;
  readonly entry: OrderEntryKind;
  /** La clé de la saisie en cours, `null` tant qu'elle ne se compose pas. */
  readonly currentKey: () => string | null;
  /** Redemande l'estimation de la saisie en cours. */
  readonly fetch: () => Promise<{
    readonly pretaxCents: number;
    readonly lateFeeCents: number;
  } | null>;
}

/**
 * Le Total HT à garder avec le brouillon. Une saisie complète dont le prix est
 * encore en calcul — juste après une reprise, ou un dernier changement —
 * l'attend plutôt que d'enregistrer « — » (Hugo, 2026-11-21) ; la réponse ne
 * vaut que si la saisie n'a pas bougé entre-temps. Une saisie incomplète
 * n'attend rien : elle n'a pas de prix.
 *
 * Un calcul refusé (heure limite passée, minimum, interlocuteur refusé) ne
 * retient jamais le brouillon : il se garde sans Total HT. Un brouillon sert
 * justement à mettre de côté une saisie qui ne passe pas encore.
 */
export async function pretaxToKeepOf(context: PretaxContext): Promise<number | null> {
  if (context.ready) {
    return draftPretaxOf(context.amounts, true, context.entry);
  }
  const key = context.currentKey();
  if (key === null) {
    return null;
  }
  const amounts = await context.fetch().catch(() => null);
  return draftPretaxOf(amounts, context.currentKey() === key, context.entry);
}
