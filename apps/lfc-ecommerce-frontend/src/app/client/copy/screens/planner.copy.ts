import type { PlannedColumnStatus, PlannerView } from '@lfd/shop-contracts';

import type { LocaleCode } from '../../client-locale.service';

/**
 * **Ce que dit le planificateur de commandes** (`/planificateur`, plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 6.1 et § 6.2).
 *
 * Les phrases d'un article qui bloque ne sont pas ici : ce sont celles du
 * refus réel, que le serveur sert avec la vérification (§ 4 bis).
 */
export interface PlannerCopy {
  readonly title: string;
  readonly lead: string;
  /** La marque à côté du titre du bandeau. */
  readonly betaBadge: string;
  /** Le mode d'aide : la bascule, le nom d'une pastille, et les huit étapes. */
  readonly helpOn: string;
  readonly helpOff: string;
  /** `{n}` le numéro, `{title}` le titre de l'étape. */
  readonly helpMarkName: string;
  readonly helpSteps: readonly { readonly title: string; readonly text: string }[];
  /** Le bandeau de bêta, toujours visible en tête du contenu. */
  readonly beta: string;
  readonly loading: string;
  readonly loadFailedTitle: string;
  readonly loadFailedBody: string;
  readonly retry: string;
  /** Le libellé de la date de départ. */
  readonly fromLabel: string;
  /** Un retrait dont le point n'est pas nommé. */
  readonly pickup: string;
  /** `{place}` le nom du point de retrait. */
  readonly pickupAt: string;
  /** `{city}` la ville livrée. */
  readonly deliveryTo: string;
  /** La recherche de produits, au-dessus des favoris. */
  readonly searchLabel: string;
  readonly searchPlaceholder: string;
  readonly searchEmpty: string;
  /** Le mot après le nombre annoncé de résultats. */
  readonly searchResults: string;
  readonly favoritesTitle: string;
  readonly favoritesEmpty: string;
  readonly addItems: string;
  /** Au repos, sur un favori : `{days}` les jours où il ne passe pas. */
  readonly notOrderableOn: string;
  /** Jours fermés pour tous les favoris : `{days}` dits en toutes lettres. */
  readonly tooLateFor: string;
  /** Le bouton e-mail de cet avis. */
  readonly writeSales: string;
  /** Le nom du menu d'un favori : `{name}`. */
  readonly addToName: string;
  readonly moveTo: string;
  readonly remove: string;
  /** Le nom du menu d'une ligne : `{name}`. */
  readonly lineActionsName: string;
  readonly increaseName: string;
  readonly decreaseName: string;
  /** Le contrôle qui ajoute UN jour choisi à la grille. */
  /** Le menu ⋮ d'une commande : `{name}` son nom. */
  readonly orderActionsName: string;
  readonly copyOrder: string;
  readonly pasteOrder: string;
  /** Noms accessibles de « Copier » et « Coller » : `{name}` la commande. */
  readonly copyName: string;
  readonly pasteName: string;
  readonly copied: string;
  readonly pasted: string;
  /** Collée sur une commande sans mode, mais ce créneau est déjà pris ce jour-là. */
  readonly pastedLinesOnly: string;
  readonly cancelCopy: string;
  /** La case d'une commande : `{name}` la commande ; celle d'un jour : `{day}`. */
  readonly selectOrderName: string;
  readonly selectDayName: string;
  /** La barre de sélection : `{n}` le nombre de commandes cochées. */
  readonly selectedOne: string;
  readonly selectedMany: string;
  readonly copySelection: string;
  readonly clearSelection: string;
  /** Plusieurs commandes copiées : `{n}` leur nombre. */
  readonly copiedSet: string;
  /** « Coller ici » sur un jour ; son nom accessible : `{day}` le jour. */
  readonly pasteHere: string;
  readonly pasteHereName: string;
  /** Ce qu'a fait « Coller ici » : `{pasted}` commandes collées, `{skipped}` sautées. */
  readonly pastedSet: string;
  /** Les articles laissés de côté, fermés ce jour-là : `{n}`. */
  readonly skippedLines: string;
  /** Le badge du jour courant, dans son en-tête. */
  readonly today: string;
  /** La tuile « + » : `{day}` le jour qu'elle ajoute. */
  readonly addNextDay: string;
  /** Les deux pas de la période de sept jours. */
  readonly previousWeek: string;
  readonly nextWeek: string;
  /** Le badge d'origine : du planificateur, ou passée en boutique. */
  readonly originPlanned: string;
  readonly originDirect: string;
  /** Les commandes directes n'ont pas pu être lues. */
  readonly directUnavailable: string;
  /** La zone de suppression du dialogue d'une commande. */
  readonly removeTitle: string;
  readonly removeAction: string;
  readonly removeMessage: string;
  readonly removeConfirm: string;
  readonly removeBusy: string;
  readonly removeGroup: string;
  readonly removed: string;
  /** `{message}` la raison du refus. */
  readonly removeFailed: string;
  readonly addDayLabel: string;
  readonly addDayHint: string;
  /** Plus aucun jour à ajouter : `{day}` l'horizon. */
  readonly allDaysShown: string;
  readonly noMoreDays: string;
  /** Une commande dont le mode et l'heure restent à choisir. */
  readonly chooseRouting: string;
  /** Le bouton d'une commande qui a son mode et son heure. */
  readonly change: string;
  /** Le même, sur une commande qui ne les a pas encore. */
  readonly choose: string;
  /** Leur nom accessible : `{name}` le nom de la commande. */
  readonly changeName: string;
  /** Une commande remplie sans mode ni heure : `{when}` l'instant de son gel. */
  readonly chooseBefore: string;
  readonly chooseBeforeUnknown: string;
  /** En pied d'un jour : une commande de plus. */
  readonly addOrder: string;
  /** Le dialogue du mode et de l'heure d'une commande. */
  readonly orderTitle: string;
  readonly orderSubtitle: string;
  readonly confirm: string;
  readonly methodLabel: string;
  readonly methodPickup: string;
  readonly methodDelivery: string;
  readonly pickupPointLabel: string;
  readonly deliveryAddressLabel: string;
  readonly windowLabel: string;
  readonly choosePlaceholder: string;
  readonly noPickupPoint: string;
  readonly noDeliveryAddress: string;
  readonly windowsLoading: string;
  readonly noWindow: string;
  /** Un créneau qui a déjà sa rangée. */
  readonly windowTaken: string;
  readonly cancel: string;
  readonly close: string;
  /** « avant 8 h » : un créneau sans borne basse. */
  readonly before: string;
  readonly daysNav: string;
  /** `{amount}` le total HT. */
  readonly totalHt: string;
  readonly indicative: string;
  readonly totalPending: string;
  readonly totalFailed: string;
  readonly emptyCell: string;
  readonly dropHere: string;
  /** `{when}` l'instant de la commande. */
  readonly convertsAt: string;
  readonly convertsUnknown: string;
  readonly frozen: string;
  readonly states: Readonly<Record<Exclude<PlannedColumnStatus, 'draft'>, string>>;
  /**
   * Où en est une commande directe — les mots de « Mes commandes », pour que
   * la même commande se dise pareil sur les deux écrans.
   */
  readonly directStates: Readonly<Record<PlannerView['directOrders'][number]['status'], string>>;
  /** En livraison, le retrait se dit « livrée ». */
  readonly directDelivered: { readonly fulfilled: string; readonly partially_handed_over: string };
  readonly viewOrder: string;
  readonly blockingOne: string;
  /** `{n}` le nombre d'articles. */
  readonly blockingMany: string;
  /** `{message}` la raison du refus. */
  readonly saveFailed: string;
  readonly reloaded: string;
  /** Le nom d'une case : `{day}` et `{slot}`. */
  readonly cellName: string;
}

const FR: PlannerCopy = {
  title: 'Planificateur',
  lead: 'Préparez vos commandes jour par jour : chaque case devient une commande quand ce jour ferme.',
  betaBadge: 'Bêta exclusive',
  helpOn: 'Activer l’aide',
  helpOff: 'Masquer l’aide',
  helpMarkName: 'Aide, étape {n} : {title}',
  helpSteps: [
    {
      title: 'Favoris',
      text: 'Cherchez un produit ou prenez un favori. Le + l’ajoute à une commande d’un jour.',
    },
    {
      title: 'Période',
      text: 'Choisissez la période : 7 jours à partir de la date, ‹ › pour avancer ou reculer, ou ajoutez un jour précis.',
    },
    {
      title: 'Un jour',
      text: 'Chaque colonne est un jour. Il peut porter plusieurs commandes ; + Une commande en ajoute une.',
    },
    {
      title: 'En-tête de commande',
      text: 'Choisissez le mode (retrait ou livraison), le lieu et l’heure. Sans eux, la commande ne passera pas.',
    },
    {
      title: 'Articles',
      text: 'Réglez les quantités avec − et +. Tout est enregistré au fil de l’eau.',
    },
    {
      title: 'Heure limite',
      text: 'La commande part toute seule à l’heure indiquée. Après, elle n’est plus modifiable.',
    },
    {
      title: 'Copier / Coller',
      text: 'Copiez une commande, même déjà passée ou faite en boutique, puis collez-la dans un autre jour.',
    },
    {
      title: 'Badges',
      text: 'Planifiée : faite ici. Directe : passée en boutique. Commandée : partie en production.',
    },
  ],
  beta: 'Le planificateur est en bêta, ouvert à quelques clients pour le moment. Une difficulté ? Écrivez au service commercial.',
  loading: 'Chargement du planificateur…',
  loadFailedTitle: 'Le planificateur n’a pas pu être chargé',
  loadFailedBody: 'Vérifiez votre connexion, puis réessayez.',
  retry: 'Réessayer',
  fromLabel: 'À partir du',
  pickup: 'Retrait',
  pickupAt: 'Retrait · {place}',
  deliveryTo: 'Livraison à {city}',
  searchLabel: 'Rechercher un produit',
  searchPlaceholder: 'Nom ou référence',
  searchEmpty: 'Aucun produit',
  searchResults: 'produits',
  favoritesTitle: 'Favoris',
  favoritesEmpty: 'Aucun favori dans cet espace. Le cœur d’un article l’ajoute ici.',
  addItems: 'Ajouter des articles',
  notOrderableOn: 'Pas commandable {days}',
  tooLateFor:
    'Il est trop tard pour commander ou modifier pour le {days}. Contactez le service commercial.',
  writeSales: 'Écrire au service commercial',
  addToName: 'Ajouter {name} à un jour',
  moveTo: 'Déplacer vers…',
  remove: 'Retirer',
  lineActionsName: 'Actions sur {name}',
  increaseName: 'Plus de {name}',
  decreaseName: 'Moins de {name}',
  orderActionsName: 'Actions de la commande : {name}',
  copyOrder: 'Copier',
  pasteOrder: 'Coller',
  copyName: 'Copier la commande : {name}',
  pasteName: 'Coller la commande copiée dans : {name}',
  copied:
    'Commande copiée : choisissez « Coller » sur une autre commande, ou « Coller ici » sur un jour.',
  pasted: 'Commande collée.',
  pastedLinesOnly:
    'Commande collée : ce créneau a déjà une commande ce jour-là, seuls les articles ont été ajoutés.',
  cancelCopy: 'Annuler la copie',
  selectOrderName: 'Sélectionner la commande : {name}',
  selectDayName: 'Sélectionner les commandes du {day}',
  selectedOne: '1 commande sélectionnée',
  selectedMany: '{n} commandes sélectionnées',
  copySelection: 'Copier la sélection',
  clearSelection: 'Tout décocher',
  copiedSet: '{n} commandes copiées : choisissez « Coller ici » sur un jour.',
  pasteHere: 'Coller ici',
  pasteHereName: 'Coller la copie à partir du {day}',
  pastedSet: 'Collées : {pasted}. Sautées : {skipped} (jour passé, fermé ou hors de la période).',
  skippedLines: 'Articles laissés de côté, car fermés ce jour-là : {n}.',
  today: 'Aujourd’hui',
  addNextDay: 'Ajouter le {day}',
  previousWeek: '7 jours précédents',
  nextWeek: '7 jours suivants',
  originPlanned: 'Planifiée',
  originDirect: 'Directe',
  directUnavailable: 'Les commandes passées en boutique ne sont pas disponibles pour l’instant.',
  removeTitle: 'Supprimer cette commande',
  removeAction: 'Supprimer',
  removeMessage: 'La commande et ses articles quittent le planificateur.',
  removeConfirm: 'Supprimer',
  removeBusy: 'Suppression…',
  removeGroup: 'Confirmer la suppression',
  removed: 'Commande supprimée.',
  removeFailed: 'La commande n’a pas été supprimée : {message}',
  addDayLabel: 'Ajouter un jour',
  addDayHint: 'Le jour choisi s’ajoute seul ; un jour déjà affiché est ignoré.',
  allDaysShown: 'Tous les jours jusqu’au {day} sont déjà affichés.',
  noMoreDays: 'On ne prépare pas plus loin pour l’instant.',
  chooseRouting: 'Choisir le mode et l’heure',
  change: 'Changer',
  choose: 'Choisir',
  changeName: 'Mode et heure de la commande : {name}',
  chooseBefore:
    'Choisissez le mode et l’heure avant {when} : sans eux, cette commande ne passera pas.',
  chooseBeforeUnknown: 'Choisissez le mode et l’heure : sans eux, cette commande ne passera pas.',
  addOrder: 'Une commande',
  orderTitle: 'Mode et heure de la commande',
  orderSubtitle: 'Chaque commande a son mode de service et son heure.',
  confirm: 'Valider',
  methodLabel: 'Mode de service',
  methodPickup: 'Retrait',
  methodDelivery: 'Livraison',
  pickupPointLabel: 'Point de retrait',
  deliveryAddressLabel: 'Adresse de livraison',
  windowLabel: 'Créneau',
  choosePlaceholder: 'Choisir…',
  noPickupPoint: 'Aucun point de retrait ne vous est proposé.',
  noDeliveryAddress:
    'Votre carnet n’a aucune adresse de livraison : ajoutez-en une depuis Mon compte.',
  windowsLoading: 'Lecture des créneaux…',
  noWindow: 'Ce lieu ne propose aucun créneau.',
  windowTaken: 'Ce jour a déjà une commande sur ce créneau.',
  cancel: 'Annuler',
  close: 'Fermer',
  before: 'avant',
  daysNav: 'Jours',
  totalHt: '{amount} HT',
  indicative: 'Prix indicatif',
  totalPending: 'Calcul du total…',
  totalFailed: 'Total indisponible',
  emptyCell: 'Glissez un favori ici, ou passez par « Ajouter à… ».',
  dropHere: 'Déposer ici',
  convertsAt: 'Se commande {when}',
  convertsUnknown: 'Heure de commande à venir',
  frozen: 'Ce jour se commande : modifiez la commande.',
  states: { placed: 'Commandée', refused: 'Non passée', missed: 'Manquée' },
  directStates: {
    placed: 'Enregistrée',
    confirmed: 'Au fournil',
    in_production: 'En route',
    ready: 'Prête',
    partially_handed_over: 'En partie retirée',
    fulfilled: 'Retirée',
    no_show: 'Non retirée',
  },
  directDelivered: { fulfilled: 'Livrée', partially_handed_over: 'En partie livrée' },
  viewOrder: 'Voir la commande',
  blockingOne: '1 article empêche la commande',
  blockingMany: '{n} articles empêchent la commande',
  saveFailed: 'Ce changement n’a pas été enregistré : {message}',
  reloaded: 'Ce jour avait changé ailleurs : le planificateur a été relu.',
  cellName: '{day}, {slot}',
};

const EN: PlannerCopy = {
  title: 'Planner',
  lead: 'Prepare your orders day by day: each cell becomes an order when that day closes.',
  betaBadge: 'Exclusive beta',
  helpOn: 'Turn help on',
  helpOff: 'Hide help',
  helpMarkName: 'Help, step {n}: {title}',
  helpSteps: [
    {
      title: 'Favourites',
      text: 'Search for a product or take a favourite. The + adds it to an order for a day.',
    },
    {
      title: 'Period',
      text: 'Choose the period: 7 days from the date, ‹ › to move back or forward, or add a specific day.',
    },
    {
      title: 'A day',
      text: 'Each column is a day. It can hold several orders; + An order adds one.',
    },
    {
      title: 'Order header',
      text: 'Choose the service (pickup or delivery), the place and the time. Without them, the order will not go through.',
    },
    { title: 'Items', text: 'Set the quantities with − and +. Everything is saved as you go.' },
    {
      title: 'Cut-off time',
      text: 'The order is placed on its own at the time shown. After that, it can no longer be changed.',
    },
    {
      title: 'Copy / Paste',
      text: 'Copy an order, even one already placed or made in the shop, then paste it into another day.',
    },
    {
      title: 'Badges',
      text: 'Planned: made here. Direct: placed in the shop. Ordered: sent to production.',
    },
  ],
  beta: 'The planner is a beta feature, open to a few customers for now. Any difficulty? Write to our sales team.',
  loading: 'Loading the planner…',
  loadFailedTitle: 'The planner could not be loaded',
  loadFailedBody: 'Check your connection, then try again.',
  retry: 'Try again',
  fromLabel: 'Starting on',
  pickup: 'Pickup',
  pickupAt: 'Pickup · {place}',
  deliveryTo: 'Delivery to {city}',
  searchLabel: 'Search for a product',
  searchPlaceholder: 'Name or reference',
  searchEmpty: 'No product',
  searchResults: 'products',
  favoritesTitle: 'Favourites',
  favoritesEmpty: 'No favourites in this space. An item’s heart adds it here.',
  addItems: 'Add items',
  notOrderableOn: 'Not orderable {days}',
  tooLateFor:
    'It’s too late to order or change anything for {days}. Please contact our sales team.',
  writeSales: 'Write to our sales team',
  addToName: 'Add {name} to a day',
  moveTo: 'Move to…',
  remove: 'Remove',
  lineActionsName: 'Actions on {name}',
  increaseName: 'More {name}',
  decreaseName: 'Less {name}',
  orderActionsName: 'Order actions: {name}',
  copyOrder: 'Copy',
  pasteOrder: 'Paste',
  copyName: 'Copy the order: {name}',
  pasteName: 'Paste the copied order into: {name}',
  copied: 'Order copied: choose “Paste” on another order, or “Paste here” on a day.',
  pasted: 'Order pasted.',
  pastedLinesOnly:
    'Order pasted: this day already has an order in that time slot, so only the items were added.',
  cancelCopy: 'Cancel the copy',
  selectOrderName: 'Select the order: {name}',
  selectDayName: 'Select the orders of {day}',
  selectedOne: '1 order selected',
  selectedMany: '{n} orders selected',
  copySelection: 'Copy the selection',
  clearSelection: 'Clear all',
  copiedSet: '{n} orders copied: choose “Paste here” on a day.',
  pasteHere: 'Paste here',
  pasteHereName: 'Paste the copy starting on {day}',
  pastedSet: 'Pasted: {pasted}. Skipped: {skipped} (past, closed or outside the period).',
  skippedLines: 'Items left out, closed on that day: {n}.',
  today: 'Today',
  addNextDay: 'Add {day}',
  previousWeek: 'Previous 7 days',
  nextWeek: 'Next 7 days',
  originPlanned: 'Planned',
  originDirect: 'Direct',
  directUnavailable: 'Orders placed in the shop are not available for now.',
  removeTitle: 'Delete this order',
  removeAction: 'Delete',
  removeMessage: 'The order and its items leave the planner.',
  removeConfirm: 'Delete',
  removeBusy: 'Deleting…',
  removeGroup: 'Confirm the deletion',
  removed: 'Order deleted.',
  removeFailed: 'The order was not deleted: {message}',
  addDayLabel: 'Add a day',
  addDayHint: 'Only the chosen day is added; a day already shown is ignored.',
  allDaysShown: 'Every day up to {day} is already shown.',
  noMoreDays: 'You cannot plan further ahead for now.',
  chooseRouting: 'Choose the service and time',
  change: 'Change',
  choose: 'Choose',
  changeName: 'Service and time of the order: {name}',
  chooseBefore:
    'Choose the service and time before {when}: without them, this order will not go through.',
  chooseBeforeUnknown: 'Choose the service and time: without them, this order will not go through.',
  addOrder: 'An order',
  orderTitle: 'Service and time of the order',
  orderSubtitle: 'Each order has its own service and time.',
  confirm: 'Confirm',
  methodLabel: 'Service',
  methodPickup: 'Pickup',
  methodDelivery: 'Delivery',
  pickupPointLabel: 'Pickup point',
  deliveryAddressLabel: 'Delivery address',
  windowLabel: 'Time slot',
  choosePlaceholder: 'Choose…',
  noPickupPoint: 'No pickup point is offered to you.',
  noDeliveryAddress: 'Your address book has no delivery address: add one from My account.',
  windowsLoading: 'Reading the time slots…',
  noWindow: 'This place offers no time slot.',
  windowTaken: 'This day already has an order in this time slot.',
  cancel: 'Cancel',
  close: 'Close',
  before: 'before',
  daysNav: 'Days',
  totalHt: '{amount} excl. VAT',
  indicative: 'Indicative price',
  totalPending: 'Working out the total…',
  totalFailed: 'Total unavailable',
  emptyCell: 'Drag a favourite here, or use “Add to…”.',
  dropHere: 'Drop here',
  convertsAt: 'Ordered {when}',
  convertsUnknown: 'Order time to come',
  frozen: 'This day is being ordered: change the order instead.',
  states: { placed: 'Ordered', refused: 'Not placed', missed: 'Missed' },
  directStates: {
    placed: 'Registered',
    confirmed: 'In the bakehouse',
    in_production: 'On the way',
    ready: 'Ready',
    partially_handed_over: 'Partly collected',
    fulfilled: 'Collected',
    no_show: 'Not collected',
  },
  directDelivered: { fulfilled: 'Delivered', partially_handed_over: 'Partly delivered' },
  viewOrder: 'View the order',
  blockingOne: '1 item prevents the order',
  blockingMany: '{n} items prevent the order',
  saveFailed: 'This change was not saved: {message}',
  reloaded: 'This day had changed elsewhere: the planner was reloaded.',
  cellName: '{day}, {slot}',
};

const IT: PlannerCopy = {
  title: 'Pianificatore',
  lead: 'Preparate i vostri ordini giorno per giorno: ogni casella diventa un ordine quando quel giorno chiude.',
  betaBadge: 'Beta esclusiva',
  helpOn: 'Attiva l’aiuto',
  helpOff: 'Nascondi l’aiuto',
  helpMarkName: 'Aiuto, passo {n}: {title}',
  helpSteps: [
    {
      title: 'Preferiti',
      text: 'Cercate un prodotto o prendete un preferito. Il + lo aggiunge a un ordine di un giorno.',
    },
    {
      title: 'Periodo',
      text: 'Scegliete il periodo: 7 giorni dalla data, ‹ › per andare avanti o indietro, oppure aggiungete un giorno preciso.',
    },
    {
      title: 'Un giorno',
      text: 'Ogni colonna è un giorno. Può contenere più ordini; + Un ordine ne aggiunge uno.',
    },
    {
      title: 'Intestazione dell’ordine',
      text: 'Scegliete la modalità (ritiro o consegna), il luogo e l’ora. Senza di essi, l’ordine non passerà.',
    },
    { title: 'Articoli', text: 'Regolate le quantità con − e +. Tutto viene salvato man mano.' },
    {
      title: 'Ora limite',
      text: 'L’ordine parte da solo all’ora indicata. Dopo, non è più modificabile.',
    },
    {
      title: 'Copia / Incolla',
      text: 'Copiate un ordine, anche già effettuato o fatto in negozio, poi incollatelo in un altro giorno.',
    },
    {
      title: 'Badge',
      text: 'Pianificato: fatto qui. Diretto: effettuato in negozio. Ordinato: partito in produzione.',
    },
  ],
  beta: 'Il pianificatore è in versione beta, aperto per ora ad alcuni clienti. Qualche difficoltà? Scrivete al servizio commerciale.',
  loading: 'Caricamento del pianificatore…',
  loadFailedTitle: 'Non è stato possibile caricare il pianificatore',
  loadFailedBody: 'Verificate la connessione, poi riprovate.',
  retry: 'Riprova',
  fromLabel: 'A partire dal',
  pickup: 'Ritiro',
  pickupAt: 'Ritiro · {place}',
  deliveryTo: 'Consegna a {city}',
  searchLabel: 'Cerca un prodotto',
  searchPlaceholder: 'Nome o riferimento',
  searchEmpty: 'Nessun prodotto',
  searchResults: 'prodotti',
  favoritesTitle: 'Preferiti',
  favoritesEmpty: 'Nessun preferito in questo spazio. Il cuore di un articolo lo aggiunge qui.',
  addItems: 'Aggiungere articoli',
  notOrderableOn: 'Non ordinabile {days}',
  tooLateFor:
    'È troppo tardi per ordinare o modificare per {days}. Contattate il servizio commerciale.',
  writeSales: 'Scrivere al servizio commerciale',
  addToName: 'Aggiungi {name} a un giorno',
  moveTo: 'Sposta a…',
  remove: 'Togli',
  lineActionsName: 'Azioni su {name}',
  increaseName: 'Più {name}',
  decreaseName: 'Meno {name}',
  orderActionsName: 'Azioni dell’ordine: {name}',
  copyOrder: 'Copia',
  pasteOrder: 'Incolla',
  copyName: 'Copia l’ordine: {name}',
  pasteName: 'Incolla l’ordine copiato in: {name}',
  copied: 'Ordine copiato: scegliete «Incolla» su un altro ordine, o «Incolla qui» su un giorno.',
  pasted: 'Ordine incollato.',
  pastedLinesOnly:
    'Ordine incollato: questo giorno ha già un ordine in quella fascia, sono stati aggiunti solo gli articoli.',
  cancelCopy: 'Annulla la copia',
  selectOrderName: 'Seleziona l’ordine: {name}',
  selectDayName: 'Seleziona gli ordini del {day}',
  selectedOne: '1 ordine selezionato',
  selectedMany: '{n} ordini selezionati',
  copySelection: 'Copia la selezione',
  clearSelection: 'Deseleziona tutto',
  copiedSet: '{n} ordini copiati: scegliete «Incolla qui» su un giorno.',
  pasteHere: 'Incolla qui',
  pasteHereName: 'Incolla la copia a partire dal {day}',
  pastedSet: 'Incollati: {pasted}. Saltati: {skipped} (giorno passato, chiuso o fuori periodo).',
  skippedLines: 'Articoli tralasciati, chiusi quel giorno: {n}.',
  today: 'Oggi',
  addNextDay: 'Aggiungi {day}',
  previousWeek: '7 giorni precedenti',
  nextWeek: '7 giorni successivi',
  originPlanned: 'Pianificato',
  originDirect: 'Diretto',
  directUnavailable: 'Gli ordini effettuati nel negozio non sono disponibili per ora.',
  removeTitle: 'Elimina questo ordine',
  removeAction: 'Elimina',
  removeMessage: 'L’ordine e i suoi articoli escono dal pianificatore.',
  removeConfirm: 'Elimina',
  removeBusy: 'Eliminazione…',
  removeGroup: 'Conferma l’eliminazione',
  removed: 'Ordine eliminato.',
  removeFailed: 'L’ordine non è stato eliminato: {message}',
  addDayLabel: 'Aggiungi un giorno',
  addDayHint: 'Si aggiunge solo il giorno scelto; un giorno già mostrato è ignorato.',
  allDaysShown: 'Tutti i giorni fino al {day} sono già mostrati.',
  noMoreDays: 'Per ora non si pianifica oltre.',
  chooseRouting: 'Scegliere la modalità e l’ora',
  change: 'Cambia',
  choose: 'Scegli',
  changeName: 'Modalità e ora dell’ordine: {name}',
  chooseBefore:
    'Scegliete la modalità e l’ora prima di {when}: senza di esse, questo ordine non passerà.',
  chooseBeforeUnknown: 'Scegliete la modalità e l’ora: senza di esse, questo ordine non passerà.',
  addOrder: 'Un ordine',
  orderTitle: 'Modalità e ora dell’ordine',
  orderSubtitle: 'Ogni ordine ha la sua modalità di servizio e la sua ora.',
  confirm: 'Conferma',
  methodLabel: 'Modalità di servizio',
  methodPickup: 'Ritiro',
  methodDelivery: 'Consegna',
  pickupPointLabel: 'Punto di ritiro',
  deliveryAddressLabel: 'Indirizzo di consegna',
  windowLabel: 'Fascia oraria',
  choosePlaceholder: 'Scegliere…',
  noPickupPoint: 'Nessun punto di ritiro vi è proposto.',
  noDeliveryAddress:
    'La vostra rubrica non ha indirizzi di consegna: aggiungetene uno da Il mio account.',
  windowsLoading: 'Lettura delle fasce orarie…',
  noWindow: 'Questo luogo non propone fasce orarie.',
  windowTaken: 'Questo giorno ha già un ordine in questa fascia oraria.',
  cancel: 'Annulla',
  close: 'Chiudi',
  before: 'prima delle',
  daysNav: 'Giorni',
  totalHt: '{amount} IVA escl.',
  indicative: 'Prezzo indicativo',
  totalPending: 'Calcolo del totale…',
  totalFailed: 'Totale non disponibile',
  emptyCell: 'Trascinate qui un preferito, oppure usate «Aggiungi a…».',
  dropHere: 'Rilasciare qui',
  convertsAt: 'Ordinato {when}',
  convertsUnknown: 'Ora dell’ordine da definire',
  frozen: 'Questo giorno è in ordinazione: modificate l’ordine.',
  states: { placed: 'Ordinato', refused: 'Non passato', missed: 'Mancato' },
  directStates: {
    placed: 'Registrata',
    confirmed: 'In forno',
    in_production: 'In viaggio',
    ready: 'Pronto',
    partially_handed_over: 'Ritirato in parte',
    fulfilled: 'Ritirato',
    no_show: 'Non ritirato',
  },
  directDelivered: { fulfilled: 'Consegnato', partially_handed_over: 'Consegnato in parte' },
  viewOrder: 'Vedi l’ordine',
  blockingOne: '1 articolo impedisce l’ordine',
  blockingMany: '{n} articoli impediscono l’ordine',
  saveFailed: 'Questa modifica non è stata salvata: {message}',
  reloaded: 'Questo giorno era cambiato altrove: il pianificatore è stato ricaricato.',
  cellName: '{day}, {slot}',
};

const DICTIONARIES: Record<LocaleCode, PlannerCopy> = { fr: FR, en: EN, it: IT };

/** Les textes du planificateur, dans la langue choisie. */
export function plannerCopy(locale: LocaleCode): PlannerCopy {
  return DICTIONARIES[locale];
}
