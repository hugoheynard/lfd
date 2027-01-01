import type { FolieEventDoorSentOutcome } from '@lfd/folie-event-contracts';

import type { VerdictKind } from '../data/judge';

const passages = (count: number): string =>
  `${String(count)} ${count > 1 ? 'passages' : 'passage'}`;

/** Ce que l'écran plein dit d'un verdict. */
export interface VerdictWords {
  readonly title: string;
  /** La raison, en quelques mots, quand le titre ne la porte pas. */
  readonly reason: string;
  readonly detail: string;
}

const VERDICTS: Readonly<Record<VerdictKind, VerdictWords>> = {
  enter: { title: 'Entrez', reason: '', detail: '' },
  already_in: { title: 'Déjà entré', reason: '', detail: '' },
  cancelled: { title: 'Billet annulé', reason: '', detail: 'Il n’est plus valable.' },
  given: {
    title: 'Billet donné',
    reason: '',
    detail: 'La personne qui l’a reçu a un autre QR : demandez le nouveau billet.',
  },
  resold: {
    title: 'Billet revendu',
    reason: '',
    detail: 'La personne qui l’a acheté a un autre QR.',
  },
  not_listed: {
    title: 'À vérifier',
    reason: 'Pas dans la liste de ce soir',
    detail: 'Billet pris après la dernière mise à jour, ou pour une autre soirée.',
  },
  forged: { title: 'Faux billet', reason: '', detail: 'Ce QR ne vient pas de nous.' },
  withdrawn: {
    title: 'Billet à faire renvoyer',
    reason: '',
    detail:
      'Ce QR n’est plus accepté. Cherchez la personne par son nom, et faites-lui renvoyer son billet.',
  },
  unverifiable: {
    title: 'À vérifier',
    reason: 'Signature non contrôlée',
    detail: 'Ce téléphone ne peut pas contrôler la signature de ce billet.',
  },
  not_a_ticket: {
    title: 'Pas un billet',
    reason: '',
    detail: 'Ce code n’est pas un billet Folie Events.',
  },
};

/** Ce qu'un signalement du serveur veut dire. */
const REPORTS: Readonly<Partial<Record<FolieEventDoorSentOutcome, string>>> = {
  duplicate: 'déjà entré par une autre porte',
  cancelled: 'billet annulé',
  foreign: 'billet d’une autre soirée',
  unknown: 'billet inconnu',
};

/** **Les mots de la porte, en français** : la langue par défaut, et la forme de toutes les autres. */
export const FR = {
  opening: 'Ouverture…',
  close: 'Fermer',
  anotherTab: {
    title: 'La porte est déjà ouverte',
    text: 'Un autre onglet de ce téléphone tient la porte. Fermez celui-ci et gardez l’autre.',
  },
  menu: {
    open: 'Menu de la porte',
    title: 'La porte',
    theme: 'Thème',
    themes: { auto: 'Automatique', light: 'Clair', dark: 'Sombre' },
    language: 'Langue',
    languages: { fr: 'Français', en: 'English' },
    stop: 'Arrêter de scanner',
    reports: 'À signaler au responsable',
  },
  open: {
    title: 'Ouvrir la porte',
    allReceived:
      'La soirée est finie : tous les passages sont reçus, et la liste est effacée de ce téléphone.',
    givenBack: 'Ce téléphone ne garde plus rien de la soirée.',
    update: 'Une nouvelle version est prête.',
    updateNow: 'Mettre à jour',
    install:
      'Installez d’abord l’application : menu de partage du navigateur, « Sur l’écran d’accueil », puis ouvrez-la depuis cette icône. Sur iPhone, un accès ouvert ici ne la suivrait pas.',
    how: 'Le responsable ouvre un accès dans la gestion de l’événement : un QR s’affiche.',
    closeCamera: 'Fermer la caméra',
    read: 'Lire le QR du responsable',
    code: 'Ou taper le code',
    codeHint: 'Le texte écrit sous le QR.',
    withCode: 'Ouvrir avec ce code',
    notNow: 'Le service ne répond pas. Vérifiez le réseau de ce téléphone, puis réessayez.',
    notFound:
      'Ce code n’ouvre rien : il a déjà servi, il a expiré, ou ce n’est pas un code d’ouverture. Demandez-en un nouveau au responsable.',
    invalid: 'Ce code n’ouvre rien. Demandez-en un nouveau au responsable.',
    throttled: 'Trop d’essais à la suite. Patientez une minute, puis réessayez.',
  },
  ready: {
    when: (day: string, doors: string) => `${day} · ouverture ${doors}`,
    score: (done: number, total: number) => `Prêt · ${String(done)} sur ${String(total)}`,
    notReady: (done: number, total: number) => `Pas prêt · ${String(done)} sur ${String(total)}`,
    ring: (done: number, total: number) => `${String(done)} sur ${String(total)}`,
    allGood: 'Tout est bon',
    todo: (what: string) => `À faire : ${what.toLowerCase()}`,
    states: { done: 'Prêt :', todo: 'À voir :', optional: 'Conseil :' },
    list: 'Liste des billets',
    listCount: (count: number) => `${String(count)} ${count > 1 ? 'billets' : 'billet'}`,
    listMissing: 'Rapprochez-vous du réseau, puis chargez-la',
    load: 'Charger',
    signatures: 'Contrôle des signatures',
    signaturesOn: 'Actif',
    signaturesOff: 'Mettez ce téléphone à jour, ou prenez-en un autre',
    offline: 'Sans réseau',
    offlineOn: 'Prêt',
    offlineOff: 'Rechargez la page',
    storage: 'Stockage des passages',
    storageOn: 'Protégé',
    storageShort: 'Place à libérer',
    storageNone: 'Ne fermez pas l’application',
    camera: 'Appareil photo',
    cameraOn: 'Autorisé',
    cameraAsk: 'Autorisez-le pour scanner',
    cameraDenied: 'Refusé : autorisez-le dans les réglages du téléphone',
    allow: 'Autoriser',
    clock: 'Heure du téléphone',
    clockOn: 'Juste',
    clockOff: 'Fausse · réglez-la',
    battery: 'Batterie',
    batteryUnknown: 'Prévoyez un chargeur',
    batteryLow: (level: string) => `${level} · branchez-le`,
    otherAsked:
      'Ce téléphone tient déjà cette porte. Pour en scanner une autre, rendez-le d’abord : ses passages partiront.',
    loadFailed: 'La liste n’a pas pu être chargée. Vérifiez le réseau, puis réessayez.',
    start: 'Commencer à scanner',
    reload: 'Recharger la liste',
    loadList: 'Charger la liste',
    trial: 'Pour essayer, lisez un code quelconque : un vrai billet scanné compte comme entré.',
  },
  giveBack: {
    ask: 'Rendre le téléphone',
    explain:
      'Les passages partent, puis la liste s’efface. Il faudra un nouveau code pour rouvrir la porte sur ce téléphone.',
    lost: (count: number) =>
      `Le serveur n’a pas reçu ${passages(count)}. Effacer maintenant les perd pour de bon.`,
    confirm: 'Rendre',
    confirmLost: 'Effacer quand même',
    keep: 'Garder',
  },
  link: {
    offline: 'Hors ligne',
    toSend: (count: number) => `${String(count)} à envoyer`,
    battery: (level: string) => `Batterie : ${level}`,
    reports: (count: number) => `${String(count)} à signaler`,
  },
  gauge: {
    label: 'Affluence',
    present: (count: number): string => (count > 1 ? 'présents' : 'présent'),
    of: (max: number) => `sur ${String(max)}`,
    left: (count: number) => (count > 1 ? `Plus que ${String(count)} places` : 'Plus qu’une place'),
    full: 'Complet',
    ring: (present: number, max: number) => `${String(present)} présents sur ${String(max)}`,
    entered: (entered: number, tickets: number) =>
      `${String(entered)} ${entered > 1 ? 'entrés' : 'entré'} · ${String(tickets)} ${tickets > 1 ? 'billets' : 'billet'}`,
    pace: 'Rythme ici',
    perMinute: '/min',
  },
  scan: {
    aim: 'Placez le QR dans le cadre',
    torch: 'Lampe',
    search: 'Chercher',
    walkIn: 'Sans billet',
    exit: 'Sortie',
    checking: 'Vérification…',
    undo: 'Annuler',
    walkInCounted: 'Entrée sans billet comptée',
    exitCounted: 'Sortie comptée',
    entryCounted: 'Entrée comptée',
    undone: 'Annulé : rien n’est compté',
    tooLate: 'Trop tard : ce passage est déjà parti',
    storageFailed:
      'Ce téléphone n’écrit plus les passages : ne fermez pas l’application, et passez la porte à un autre téléphone dès que possible.',
    rejected:
      'Le serveur refuse les envois de ce téléphone. Les passages restent gardés ici : prévenez le responsable.',
    full: (max: number) => `Le lieu est plein : ${String(max)} personnes au maximum.`,
    aside: (count: number) => `Le serveur refuse ${passages(count)}, et tout est gardé ici.`,
    resend: 'Renvoyer',
    aTicket: 'Un billet',
    reports: REPORTS,
    toCheck: 'à vérifier',
    report: (at: string, who: string, what: string) => `${at} · ${who} : ${what}`,
  },
  recent: {
    title: 'Derniers passages',
    entry: 'Entrée',
    forced: 'Entrée forcée',
    exit: 'Sortie',
    walkIn: 'Sans billet',
    aTicket: 'Un billet',
  },
  camera: {
    image: 'Image de la caméra',
    starting: 'Ouverture de la caméra…',
    denied:
      'L’appareil photo est refusé à cette page. Autorisez-le dans les réglages du téléphone, puis relancez la caméra. En attendant, cherchez les billets par nom.',
    unavailable:
      'L’appareil photo ne s’ouvre pas : une autre application s’en sert peut-être. Fermez-la, puis relancez la caméra.',
    noEngine:
      'La lecture des codes ne s’est pas chargée. Vérifiez le réseau, puis relancez la caméra.',
    restart: 'Relancer la caméra',
  },
  search: {
    title: 'Chercher',
    field: 'Nom ou code du billet',
    clear: 'Effacer',
    filter: 'Montrer',
    filters: { all: 'Tous', out: 'Pas entrés', in: 'Entrés' },
    entered: (at: string) => `Entrée ${at}`,
    notEntered: 'Pas entré',
    cancelled: 'Annulé',
    none: 'Personne à ce nom dans la liste. Essayez le nom de qui a pris les billets.',
    noneHere: 'Personne à ce nom avec ce filtre.',
    more: (count: number) =>
      count > 1 ? `${String(count)} autres résultats · précisez` : '1 autre résultat · précisez',
  },
  verdict: {
    words: VERDICTS,
    guestOf: (name: string) => `Invité de ${name}`,
    seat: (table: number, seat: number) => `Table ${String(table)} · place ${String(seat)}`,
    firstEntry: 'Première entrée',
    usedBefore: 'Ce billet a déjà servi.',
    here: 'ici',
    anotherDoor: 'une autre porte',
    next: 'Touchez pour continuer',
    searchName: 'Chercher son nom',
    reload: 'Recharger',
    reloadFailed: 'La liste n’a pas pu être rechargée : vérifiez le réseau.',
    refuse: 'Refuser',
    refuseAndGo: 'Refuser et continuer',
    hold: 'Maintenir pour faire entrer',
    holdHint: 'Maintenez 1 seconde : l’entrée sera signalée au responsable.',
  },
  closing: {
    cutTitle: 'Cet accès est fermé',
    cut: 'Le responsable a coupé cet accès, ou il a expiré. La liste est effacée de ce téléphone.',
    cutLost: (count: number) =>
      `Le serveur n’a pas reçu ${passages(count)}, et ne l’acceptera plus. Dites-le au responsable.`,
    forget: 'J’ai compris, effacer',
    over: (door: string) => `Fin de soirée · ${door}`,
    title: 'Belle porte.',
    allArrived: 'Tous les passages sont arrivés. La liste est effacée de ce téléphone.',
    left: (count: number) =>
      `Le serveur n’a pas reçu ${passages(count)}. Gardez l’application ouverte, avec du réseau : l’envoi se fait seul. La liste des noms est déjà effacée.`,
    send: 'Envoyer maintenant',
    entries: (count: number): string => (count > 1 ? 'entrées ici' : 'entrée ici'),
    peakAt: (at: string) => `pic à ${at}`,
    noPeak: 'pic',
    refusals: 'refus',
    pending: 'en attente',
    quarters: 'Entrées par quart d’heure',
    quarter: (at: string, count: number) => `${at} : ${String(count)}`,
  },
};

/** Ce que toute langue doit dire. */
export type Dictionary = typeof FR;
