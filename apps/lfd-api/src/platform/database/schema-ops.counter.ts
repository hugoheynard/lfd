import { Injectable } from "@nestjs/common";

import { Clock } from "../time/clock.js";

/**
 * **Combien d'opérations, et pour quel schéma.**
 *
 * Prisma Postgres facture à l'**opération**, et une opération est *un appel de
 * client ORM* — pas une instruction SQL. Son tableau de bord compte par base ;
 * il ne sait rien des schémas, qui n'existent pas dans sa comptabilité. Pour
 * savoir lequel mange le forfait, il faut donc compter chez nous.
 *
 * Ce compteur est branché sur `$allOperations` : il s'incrémente **une fois par
 * appel ORM**, exactement l'unité facturée. Compter les instructions SQL aurait
 * été gratuit — `pg_stat_user_tables` porte déjà la colonne `schemaname` — mais
 * une requête avec `include` en touche trois : le chiffre aurait été juste,
 * réponse à une autre question, et il aurait fini par servir à décider.
 *
 * Il vit en mémoire du processus et repart de zéro à chaque redémarrage. C'est
 * assumé : ce qu'on lit est un **taux**, pas un total de facturation — le
 * total, c'est Prisma qui l'a.
 */
@Injectable()
export class SchemaOpsCounter {
  private readonly counts = new Map<string, number>();
  /**
   * Le même compte, par modèle. Le schéma dit quel bloc consomme ; le modèle
   * dit quelle table, et c'est elle qui désigne l'écran ou la tâche qui la
   * relit en boucle. Borné par le nombre de modèles du schéma Prisma.
   */
  private readonly modelCounts = new Map<string, number>();
  private startedAt: number | null = null;

  constructor(private readonly clock: Clock) {}

  /** Une opération de plus, rangée sous le schéma de son modèle. */
  record(model: string | undefined): void {
    const now = this.clock.now().getTime();
    this.startedAt ??= now;
    const bucket = schemaOf(model);
    this.counts.set(bucket, (this.counts.get(bucket) ?? 0) + 1);
    const modelKey = model ?? RAW_BUCKET;
    this.modelCounts.set(modelKey, (this.modelCounts.get(modelKey) ?? 0) + 1);
  }

  /**
   * **Le cumul brut, par schéma** — sans division ni fenêtre.
   *
   * Distinct de {@link perMinute}, qui rend un TAUX et se tait sous une seconde
   * d'observation. Ici on rend ce qui a été compté, tout de suite : c'est ce
   * qu'il faut pour répondre à « combien d'opérations cette requête a-t-elle
   * coûté », qui n'est pas la même question que « à quel rythme tourne ce
   * processus ».
   *
   * Sert le budget d'opérations éprouvé en e2e — un nombre de requêtes qui
   * grandit avec la taille du panier est la définition d'un N+1, et c'est un
   * défaut qui ne se voit jamais sur un jeu de données de test.
   */
  snapshot(): readonly SchemaOpsCount[] {
    return [...this.counts.entries()]
      .map(([schema, operations]) => ({ schema, operations }))
      .sort((left, right) => right.operations - left.operations);
  }

  /** Le total, tous schémas confondus. */
  total(): number {
    return [...this.counts.values()].reduce((sum, count) => sum + count, 0);
  }

  /**
   * Le taux observé, par schéma, en opérations par minute.
   *
   * Un taux et non un cumul : un cumul depuis le démarrage n'est comparable ni
   * d'un écran à l'autre, ni d'un déploiement au suivant — deux processus d'âges
   * différents rendraient des chiffres incomparables sur la même carte.
   */
  perMinute(): readonly SchemaOpsRate[] {
    const minutes = this.elapsedMinutes();
    if (minutes === null) {
      return [];
    }
    return [...this.counts.entries()]
      .map(([schema, operations]) => ({ schema, operations, perMinute: operations / minutes }))
      .sort((left, right) => right.operations - left.operations);
  }

  /**
   * Les modèles les plus sollicités, en opérations par minute, chacun avec
   * son schéma. Vide sous une seconde d'observation, comme {@link perMinute}.
   */
  modelsPerMinute(limit: number): readonly ModelOpsRate[] {
    const minutes = this.elapsedMinutes();
    if (minutes === null) {
      return [];
    }
    return [...this.modelCounts.entries()]
      .map(([model, operations]) => ({
        model,
        schema: model === RAW_BUCKET ? RAW_BUCKET : schemaOf(model),
        operations,
        perMinute: operations / minutes,
      }))
      .sort((left, right) => right.operations - left.operations)
      .slice(0, limit);
  }

  /** L'instant de la première opération comptée, ou `null` avant elle. */
  countingSince(): Date | null {
    return this.startedAt === null ? null : new Date(this.startedAt);
  }

  /**
   * Minutes écoulées depuis la première opération, ou `null` tant qu'il est trop
   * tôt pour diviser. Sous une seconde, un taux serait du bruit multiplié par
   * soixante — et ce bruit-là s'afficherait comme une mesure.
   */
  private elapsedMinutes(): number | null {
    if (this.startedAt === null) {
      return null;
    }
    const elapsedMs = this.clock.now().getTime() - this.startedAt;
    return elapsedMs < MIN_ELAPSED_MS ? null : elapsedMs / 60_000;
  }
}

/** Sous une seconde d'observation, on ne rend pas de taux. */
const MIN_ELAPSED_MS = 1_000;

/** Ce qui a été compté sous un schéma, sans mise en forme. */
export interface SchemaOpsCount {
  readonly schema: string;
  readonly operations: number;
}

/** Le régime d'un modèle Prisma (ou du SQL brut). */
export interface ModelOpsRate {
  readonly model: string;
  readonly schema: string;
  readonly operations: number;
  readonly perMinute: number;
}

export interface SchemaOpsRate {
  /** Le schéma Postgres, ou `RAW_BUCKET` pour ce qui ne passe par aucun modèle. */
  readonly schema: string;
  readonly operations: number;
  readonly perMinute: number;
}

/**
 * Ce qui n'a pas de modèle : `$queryRaw`, `$executeRaw`, `$transaction`. Ces
 * appels sont facturés comme les autres, et les taire ferait mentir le total —
 * or c'est le total qui approche la facture.
 */
export const RAW_BUCKET = "SQL brut";

/** Le schéma par défaut : celui de la très grande majorité des modèles. */
const DEFAULT_SCHEMA = "public";

/**
 * **Les modèles qui ne vivent pas dans `public`.**
 *
 * Écrits ici plutôt que déduits : Prisma 7 n'expose plus de DMMF utilisable au
 * runtime, et déduire du nom serait deviner. La dérive est rattrapée par un
 * test qui relit `schema.prisma` et compare — un modèle ajouté dans `growth`
 * sans passer ici fait rougir la suite au lieu d'être compté sous `public`,
 * silencieusement et à tort.
 */
const NON_PUBLIC_SCHEMA_OF_MODEL: Readonly<Record<string, string>> = {
  ActivityEvent: "growth",
  LeadScore: "growth",
  // La société émettrice : son propre schéma, sans métier de l'application.
  LegalEntity: "legal_entities",
  Lead: "growth",
  MarketNafCode: "growth",
  MarketZone: "growth",
  CompanyTermination: "growth",
  AvailabilityRule: "growth",
  AvailabilityException: "growth",
  Appointment: "growth",
  BookingPolicySettings: "growth",
  ProductAudienceCounter: "growth",
  NodeStatusLog: "ops",
  MailSend: "ops",
  WebhookEvent: "ops",
  PostDeployRun: "ops",
  // Le bloc des e-mails (S1, 2026-11-06) : sa table était comptée sous `public`.
  MailRequest: "mail",
  // Les retours de Resend rangés avant d'être appliqués (suivi, T1, 2026-11-08).
  MailDeliveryEvent: "mail",
  // Les sujets d'une demande (`le-sujet-des-e-mails.md`, E1, 2026-11-08).
  MailRequestSubject: "mail",
  // Les consultations du suivi (`le-suivi-des-e-mails.md`, T2).
  MailRecipientReveal: "mail",
  MailRecipientSearch: "mail",
  MailRecipientSearchHit: "mail",
  // Le registre de préférence marketing (plan de désinscription, U2) — oublié
  // ici à son lot ; et ses consultations par le staff (C4).
  MailMarketingPreference: "mail",
  MailPreferenceConsultation: "mail",
  MailPreferenceConsultationHit: "mail",
  // L'éditeur (S4, S5, C1, C3 — 2026-11-07) : documents, chartes, identité d'envoi.
  MailDocument: "mail",
  MailDocumentVersion: "mail",
  MailCharter: "mail",
  MailCharterVersion: "mail",
  MailSenderIdentity: "mail",
  // L'encaissement (`src/payment/`) : les paiements par carte, le témoin de
  // leur reprise, les demandes de remboursement, le carnet, le client du
  // payeur par compte, et les liens, les virements reçus et leurs parts.
  CardPayment: "payment",
  CardCustomer: "payment",
  CardIntentRelabel: "payment",
  CardPaymentTakeover: "payment",
  CardRefundRequest: "payment",
  CardRefund: "payment",
  PayLink: "payment",
  PayLinkTest: "payment",
  TransferReceived: "payment",
  TransferAllocation: "payment",
  CardAccountEntity: "payment",
  // Le panier de la boutique, sorti de `public` dans son bloc `src/shop-cart/`.
  ShopCart: "cart",
  // Le référentiel, depuis B4. Il avait sa propre BASE : ses opérations
  // n'apparaissaient donc nulle part dans ce compteur, et le forfait qu'elles
  // consommaient se lisait sur une autre facture. Elles comptent ici désormais,
  // sous leur schéma.
  SkuRegistry: "pim",
  Operation: "pim",
  OperationItem: "pim",
  Category: "pim",
  CategoryContextVat: "pim",
  // Les deux satellites d'une famille : ses textes, et ses rattachements à la
  // bibliothèque de médias. Optionnels tous les deux — pas de ligne quand rien
  // n'est renseigné.
  CategoryEditorial: "pim",
  CategoryMedia: "pim",
  ProductContextVat: "pim",
  SalesContext: "pim",
  VatRate: "pim",
  Product: "pim",
  PimChange: "pim",
  ProductVariant: "pim",
  ProductPackaging: "pim",
  // Hors service depuis le 2026-09-22 : plus aucun code ne l'ouvre, et la table
  // reste en base le temps qu'un déploiement à part la supprime. Elle reste donc
  // ici — cette liste décrit le SCHÉMA, pas ce que le code lit.
  // Les deux tables qui l'ont remplacée (`plan-separer-allergenes-et-nutrition.md`).
  VariantAllergens: "pim",
  NutritionValues: "pim",
  OrderTimeLimit: "pim",
  OrderTimeLimitExclusion: "pim",
  ProductEditorial: "pim",
  // Les options de commande : les groupes, leurs choix, et leur activation
  // sur une fiche.
  OptionGroup: "pim",
  OptionChoice: "pim",
  ProductOptionActivation: "pim",
  ProductReadiness: "pim",
  CatalogContent: "pim",
  CatalogRevision: "pim",
  CatalogRevisionItem: "pim",
  CatalogRevisionPublication: "pim",
  CatalogReemissionJob: "pim",
  // Les deux référentiels de provenance, et la liaison qui les cite. Le
  // troisième motif « une dimension pilotée par la donnée » du référentiel,
  // après les contextes de vente et les taux.
  Appellation: "pim",
  Ingredient: "pim",
  ProductIngredient: "pim",
  // Le référentiel d'allergènes, semé et verrouillé par migration, et la
  // liaison qui le pose sur l'ingrédient.
  AllergenCategory: "pim",
  AllergenEntry: "pim",
  IngredientAllergen: "pim",
  // La MÉDIATHÈQUE a son schéma depuis le 2026-09-23 : la table n'a pas été
  // recopiée, elle a changé de schéma d'un `SET SCHEMA` instantané.
  MediaAsset: "media",
  /** L'historique des dépôts REFUSÉS — des tentatives, pas des images. */
  MediaSeries: "media",
  MediaUploadFailure: "media",
  ProductMedia: "pim",
  VariantMedia: "pim",
  B2bChannelBinding: "pim",

  // Le fournil, qui tient sa propre écriture depuis le 2026-09-07. Il ne connaît
  // une commande que par un identifiant opaque et un snapshot : aucune de ces
  // tables n'a de clé étrangère vers `public`, et c'est ce qui rend le compteur
  // par schéma lisible — un pic ici est un pic de production, pas de commerce.
  ProductionDay: "production",
  ProductionDayChange: "production",
  ProductionOrder: "production",
  ProductionOrderLine: "production",
  ProductionCount: "production",
  // Les fournées (2026-09-28, plan `la-fiche-d-atelier.md`, D1) : une
  // ligne par sortie de four, lue avec la journée.
  ProductionBatch: "production",
  // Le paramétrage du four — combien de pièces tiennent dans un contenant. Il
  // n'est lu qu'à l'ouverture d'une fiche d'atelier ; s'il pesait un jour dans
  // le compteur, c'est qu'une lecture le redemande par ligne au lieu d'un coup.
  ProductionContainer: "production",
  // Les trois tables du retrait, dans leur schéma depuis le 2026-11-03
  // (`documentation/retrait/le-retrait.md`).
  OrderHandover: "handover",
  // La garde passée au livreur (2026-10-01, `a-la-porte.md`, BQ) : écrite
  // par le retrait après un départ, lue par le fournil avant un verdict.
  OrderDeparture: "handover",
  // Les pièces d'une remise à la porte (2026-10-01, `a-la-porte.md`, B1) :
  // écrites par le retrait avec l'attestation, relues au rejeu du livreur.
  OrderHandoverProof: "handover",
  // Le retrait d'une commande annulée par l'équipe (2026-10-12, doc
  // `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.4) : écrit par le guichet du
  // fournil, relu par la clôture et le retirage sous le verrou.
  OrderWithdrawal: "production",
  // La révision d'une commande notée sous le verrou de la journée (plan de modification, §9.1).
  OrderRevisionNotice: "production",
  // Le contrôle qualité du superviseur (2026-09-28, plan `le-controle-qualite.md`,
  // QC2) : un verdict par ligne, ses photos, et les dépôts qui attendent leur verdict.
  ProductionQualityCheck: "production",
  ProductionQualityPhoto: "production",
  ProductionQualityUpload: "production",
  // Où le contrôle se rend (Réglages › Commandes, 2026-10-26) : un réglage unique.
  ProductionQualitySettings: "production",
  // Les tranches de production (Réglages › Production, 2026-10-28) : un réglage unique.
  ProductionTrancheSettings: "production",
  // Le rangement du fournil (Réglages › Production, 2026-10-30) : un réglage unique.
  ProductionDisplaySettings: "production",
  ProductionDossierCopySettings: "production",
  // Qui arrête le plan, et le secours du mode manuel : un réglage unique.
  ProductionPlanArrestSetting: "production",
  // Les raccourcis du fournil (Réglages › Production, 2026-10-28) : un réglage par produit.
  ProductionBatchShortcut: "production",
  // Les postes du fournil et le poste de chaque produit (Réglages › Production, 2026-11-16).
  ProductionWorkstation: "production",
  ProductionWorkstationProduct: "production",
  // Les niveaux de suivi (`fournil/les-niveaux-de-suivi.md`) : le réglage
  // unique, le niveau figé d'une journée, et les problèmes déclarés au rouge.
  ProductionTrackingSettings: "production",
  ProductionDayTrackingLevel: "production",
  ProductionProblem: "production",
  ProductionProvisionalPrint: "production",
  // Les versions du plan d'une journée (`fournil/les-versions-du-plan.md`).
  PlanVersion: "production",
  // La remise au colisage (2026-10-04, `colisage/colisage.md`, K1) :
  // une ligne par fournée déclarée, et une par retour.
  ProductionHandoff: "production",
  // L'étape d'une ligne sur un poste qui ne finit pas (un produit sur
  // plusieurs postes, `fournil/un-produit-sur-plusieurs-postes.md`).
  ProductionLineStep: "production",
  // L'arrêt du plan et l'envoi du dossier (2026-10-06,
  // `fournil/arret-du-plan.md`, `fournil/dossier-prod-du-jour.md`) : le
  // réglage, les jours fermés, la tentative d'arrêt automatique, les
  // destinataires du dossier et la trace de chaque envoi.
  ProductionSettings: "production",
  ProductionClosedDay: "production",
  ProductionAutoCloseAttempt: "production",
  ProductionDossierRecipient: "production",
  ProductionDossierDispatch: "production",
  // La livraison : son code vit dans `src/delivery/`, ses tables dans son
  // propre schéma depuis le 2026-09-30 (`architecture-isolation-livraison.md`, SD-D1). Un
  // pic sur la flotte est un geste de réglage, rare par nature.
  // Son journal de journée — alimenté par les déclencheurs, balayé la nuit.
  DeliveryDayChange: "delivery",
  DeliveryVehicle: "delivery",
  DeliveryDeparture: "delivery",
  DeliveryDoorstepSettings: "delivery",
  // La composition (lot 3) : quelques écritures par geste, un matin.
  DeliveryRound: "delivery",
  DeliveryRoundStop: "delivery",
  // Le chargement (lot 4) : une écriture par bac scanné, un matin, au dépôt.
  DeliveryBin: "delivery",
  DeliveryBinLoad: "delivery",
  DeliveryStopExecution: "delivery",
  // Les corrections du carnet (`gps-y-aller-et-position.md` §6) : une ligne par décision du bureau.
  DeliveryAddressSuggestionDecision: "delivery",
  // À la porte (plan « À la porte », lot A) : un signalement par problème, en route.
  DeliveryIncident: "delivery",
  DeliveryInternalTransfer: "delivery",
  DeliveryInternalTransferItem: "delivery",
  DeliveryInternalTransferManifestLine: "delivery",
  // La décision du commercial (plan « À la porte », B3) : une ligne par arrêt signalé.
  DeliveryStopDecision: "delivery",
  // Le calculateur de tournée (lot 7) : un réglage, et le cache du géocodage.
  DeliveryRoutingSettings: "delivery",
  DeliveryGeocode: "delivery",
  // L'accusé du texte d'information du livreur (rgpd-livreur.md §7) : une ligne par version lue.
  DeliveryDriverNoticeAcknowledgement: "delivery",
  // Les scénarios du simulateur (L9-C7) : réglage, sans journée ni client.
  DeliverySimulationScenario: "delivery",
  // Les bacs et leurs contenances (lot 4 bis, tranche A) : un réglage, une case à la fois.
  DeliveryBinType: "delivery",
  DeliveryBinCapacity: "delivery",
  // La bibliothèque d'achat (lot B1) : des candidats, saisis à la main, rarement.
  DeliveryPurchaseVehicleCandidate: "delivery",
  DeliveryPurchaseBinCandidate: "delivery",
  // Les scénarios d'achat (lot B3) : une sélection nommée, enregistrée à la main.
  DeliveryPurchaseScenario: "delivery",
  // Le plan arrêté vu par la livraison (CA6a) : une ligne par journée, écrite
  // par l'abonné à la clôture — quelques écritures par jour.
  DeliveryDayReadiness: "delivery",
  DeliveryDayReadinessShipment: "delivery",
  // La boîte d'envoi (la-boite-d-envoi.md) : le relais l'écrit surtout en
  // SQL brut — compté dans le seau brut ; seul le rejeu passe par ces modèles.
  OutboxMessage: "platform",
  OutboxDelivery: "platform",
  // Les intentions des gestes du staff (revue du service d'e-mails, cas 4,
  // 2026-11-06) : un double clic n'exécute qu'une fois.
  GestureIntent: "platform",
  // Le colisage, en ombre (2026-10-04, `colisage/colisage.md`, K1) :
  // écrit par les abonnés durables, une ligne par fait reçu. La réserve
  // s'écrit aussi en SQL brut — comptée dans le seau brut.
  PackingOrder: "packing",
  PackingLine: "packing",
  PackingSettings: "packing",
  PackingStock: "packing",
  PackingReceipt: "packing",
  // La bascule (K2) : les demandes de retour des deux côtés, et le journal de
  // journée du colisage (écrit par ses déclencheurs, balayé seulement).
  PackingReturn: "packing",
  PackingDayChange: "packing",
  // K2b : les contenants d'une commande et leur contenu.
  PackingContainer: "packing",
  PackingContainerLine: "packing",
  // Le colisage simple (C4) : ce que les corrections du fournil ont baissé.
  PackingAppliedCorrection: "packing",
  ProductionReturnRequest: "production",
  // Le réassort (R3a, R3b, 2026-10-22) : figé au plan du fournil, puis
  // recopié au colisage pour y être emballé.
  ProductionResupply: "production",
  ProductionResupplyLine: "production",
  PackingResupply: "packing",
  PackingResupplyLine: "packing",
  PackingStockReservation: "packing",
  // Les paniers récurrents, dans leur bloc `src/recurring/`.
  Basket: "recurring",
  BasketLine: "recurring",
  Occurrence: "recurring",
  PlannedColumn: "recurring",
  // Les événements et leurs fiches de fonction, dans leur bloc `src/events/`.
  Event: "events",
  EventContact: "events",
  EventLine: "events",
  EventPurchaseOrder: "events",
  EventPurchaseOrderCounter: "events",
  EventSupplier: "events",
  EventSupplyOrder: "events",
  FunctionSheet: "events",
  // Le plan de table, dans son bloc `src/seating/`.
  LegalText: "legal_texts",
  LegalTextVersion: "legal_texts",
  SeatingBookingCelebration: "seating",
  SeatingBookingCode: "seating",
  SeatingDiningTable: "seating",
  SeatingGuestAllergies: "seating",
  SeatingParty: "seating",
  SeatingPartyBooking: "seating",
  SeatingPartyRequest: "seating",
  SeatingPlan: "seating",
  SeatingRoom: "seating",
  SeatingSetup: "seating",
  SeatingTableModel: "seating",
  SeatingSeatAssignment: "seating",
  // Folie Event, la billetterie, dans son bloc `src/folie-event/`.
  FolieEventCompanyAccess: "folie_event",
  FolieEventEvent: "folie_event",
  FolieEventEventNumberCounter: "folie_event",
  FolieEventEventSlug: "folie_event",
  FolieEventRecurringEvent: "folie_event",
  FolieEventRecurringEventDay: "folie_event",
  FolieEventRecurringEventTheme: "folie_event",
  FolieEventRecurringSlot: "folie_event",
  FolieEventRecurringTicketType: "folie_event",
  FolieEventRegistration: "folie_event",
  FolieEventSeatStock: "folie_event",
  FolieEventSession: "folie_event",
  FolieEventTheme: "folie_event",
  FolieEventTicket: "folie_event",
  FolieEventTicketTransfer: "folie_event",
  FolieEventTicketType: "folie_event",
  FolieEventTicketTypeStock: "folie_event",
  FolieEventResaleListing: "folie_event",
  FolieEventEventMessage: "folie_event",
  FolieEventEventMessageRecipient: "folie_event",
  FolieEventSpaceChoice: "folie_event",
  FolieEventOfferLink: "folie_event",
  FolieEventOfferLinkClaim: "folie_event",
  FolieEventVenue: "folie_event",
  FolieEventBusinessLedgerAccount: "folie_event",
  FolieEventCancellation: "folie_event",
  FolieEventCancellationRefundFailure: "folie_event",
  FolieEventDoorAccess: "folie_event",
  FolieEventDoorPassage: "folie_event",
  FolieEventDoorPresence: "folie_event",
  FolieEventDoorSessionRev: "folie_event",
  FolieEventFunnelStep: "folie_event",
  FolieEventLedgerExport: "folie_event",
  FolieEventLedgerExportPiece: "folie_event",
  FolieEventLedgerSettings: "folie_event",
  FolieEventOrderRefund: "folie_event",
  FolieEventPromoCode: "folie_event",
  FolieEventPromoUse: "folie_event",
  FolieEventPurchase: "folie_event",
  FolieEventPurchaseCreditNote: "folie_event",
  FolieEventPurchaseInvoice: "folie_event",
  FolieEventPurchaseInvoiceRefusal: "folie_event",
  FolieEventPurchaseLedgerAccount: "folie_event",
  FolieEventRefundDecision: "folie_event",
  FolieEventRefundDecisionLine: "folie_event",
  FolieEventRefundWish: "folie_event",
  FolieEventSeatHold: "folie_event",
  FolieEventSelection: "folie_event",
  FolieEventTicketOffer: "folie_event",
  FolieEventTicketTypePriceStep: "folie_event",
  FolieEventTicketingKey: "folie_event",
  EventOrderTerms: "events",
  EventOrder: "events",
  // Le catalogue de la Folie Shop, dans son bloc `src/folie-shop/`.
  FolieShopCategory: "folie_shop",
  FolieShopCategorySlug: "folie_shop",
  FolieShopCollection: "folie_shop",
  FolieShopCollectionProduct: "folie_shop",
  FolieShopCollectionSlug: "folie_shop",
  FolieShopColour: "folie_shop",
  FolieShopListingVariant: "folie_shop",
  FolieShopProduct: "folie_shop",
  FolieShopProductColour: "folie_shop",
  FolieShopProductFormat: "folie_shop",
  FolieShopProductMedia: "folie_shop",
  FolieShopProductSlug: "folie_shop",
  FolieShopSize: "folie_shop",
  FolieShopSizeChart: "folie_shop",
  FolieShopVariant: "folie_shop",
  FolieShopVariantPriceChange: "folie_shop",
  // Le stock de la Folie Shop, sous-contexte `src/folie-shop/stock/`.
  FolieShopStockAllocation: "folie_shop",
  FolieShopStockBin: "folie_shop",
  FolieShopStockItem: "folie_shop",
  FolieShopStockLevel: "folie_shop",
  FolieShopStockLocation: "folie_shop",
  FolieShopStockMovement: "folie_shop",
  FolieShopStockReceipt: "folie_shop",
  FolieShopStockReceiptCount: "folie_shop",
  FolieShopStockReceiptLine: "folie_shop",
  FolieShopStockReceiptLineValue: "folie_shop",
  FolieShopStockReceiptRate: "folie_shop",
  FolieShopStockReceiptScan: "folie_shop",
  FolieShopStockReservation: "folie_shop",
  FolieShopStockDocumentCounter: "folie_shop",
  FolieShopStockApprovalThreshold: "folie_shop",
  FolieShopStockCostVariance: "folie_shop",
  FolieShopStockCount: "folie_shop",
  FolieShopStockCountLine: "folie_shop",
  FolieShopStockCountParticipant: "folie_shop",
  FolieShopStockCountEntry: "folie_shop",
  FolieShopStockWriteOff: "folie_shop",
  FolieShopStockWriteOffLine: "folie_shop",
  FolieShopStockShopSales: "folie_shop",
  FolieShopStockShopSalesLine: "folie_shop",
  FolieShopStockDiscrepancy: "folie_shop",
  FolieShopStockDiscrepancyOrigin: "folie_shop",
  FolieShopStockTransfer: "folie_shop",
  FolieShopStockTransferCount: "folie_shop",
  FolieShopStockTransferCounter: "folie_shop",
  FolieShopStockTransferLine: "folie_shop",
  FolieShopStockTransferPick: "folie_shop",
  FolieShopStockTransferScan: "folie_shop",
  FolieShopStockValue: "folie_shop",
  FolieShopStockCountCadence: "folie_shop",
  FolieShopStockCustomerReturn: "folie_shop",
  FolieShopStockCustomerReturnLine: "folie_shop",
  FolieShopStockDoubt: "folie_shop",
  FolieShopStockKitOrder: "folie_shop",
  FolieShopStockKitOrderLine: "folie_shop",
  FolieShopStockKitRecipe: "folie_shop",
  FolieShopStockKitRecipeComponent: "folie_shop",
  FolieShopStockLastCount: "folie_shop",
  FolieShopStockOrderLineSale: "folie_shop",
  FolieShopStockOrderLineSaleItem: "folie_shop",
  FolieShopStockPickChange: "folie_shop",
  FolieShopStockPreorder: "folie_shop",
  FolieShopStockPreorderQuota: "folie_shop",
  FolieShopStockReplenishmentRule: "folie_shop",
  FolieShopStockShopSalesComponent: "folie_shop",
  FolieShopStockTransferLatenessNotice: "folie_shop",
  FolieShopStockWebSource: "folie_shop",
  // Les achats de la Folie Shop, sous-contexte `src/folie-shop/purchasing/`.
  FolieShopLandedCost: "folie_shop",
  FolieShopPackingCarton: "folie_shop",
  FolieShopPackingCartonLine: "folie_shop",
  FolieShopPackingList: "folie_shop",
  FolieShopPackingListLayout: "folie_shop",
  FolieShopPurchaseOrder: "folie_shop",
  FolieShopPurchaseOrderCounter: "folie_shop",
  FolieShopPurchaseOrderItem: "folie_shop",
  FolieShopPurchaseOrderLine: "folie_shop",
  FolieShopShipment: "folie_shop",
  FolieShopShipmentLatenessNotice: "folie_shop",
  FolieShopShipmentLine: "folie_shop",
  FolieShopShipmentReceiptLine: "folie_shop",
  FolieShopSupplier: "folie_shop",
  FolieShopSupplierCredit: "folie_shop",
  FolieShopSupplierInvoice: "folie_shop",
  FolieShopSupplierInvoiceGap: "folie_shop",
  FolieShopSupplierInvoiceLine: "folie_shop",
  FolieShopSupplierPack: "folie_shop",
  FolieShopSupplierPackLine: "folie_shop",
  FolieShopSupplierReturn: "folie_shop",
  FolieShopSupplierReturnLine: "folie_shop",
  FolieShopOrderBudgetAcceptance: "folie_shop",
  FolieShopOrderBudgetAcceptanceLine: "folie_shop",
  FolieShopOrderBudgetAcceptanceUncounted: "folie_shop",
  FolieShopPurchaseCoverage: "folie_shop",
  FolieShopSeason: "folie_shop",
  FolieShopSeasonBudget: "folie_shop",
  FolieShopSeasonPlanRate: "folie_shop",
  FolieShopSeasonProduct: "folie_shop",
  FolieShopSizeCurve: "folie_shop",
  FolieShopSizeCurveWeight: "folie_shop",
};

/** Le schéma d'un modèle, ou le seau du SQL brut quand il n'y a pas de modèle. */
export function schemaOf(model: string | undefined): string {
  if (model === undefined) {
    return RAW_BUCKET;
  }
  return NON_PUBLIC_SCHEMA_OF_MODEL[model] ?? DEFAULT_SCHEMA;
}

/** Les modèles déclarés hors `public` — lu par le test de parité, et par lui seul. */
export const DECLARED_NON_PUBLIC_MODELS: Readonly<Record<string, string>> =
  NON_PUBLIC_SCHEMA_OF_MODEL;
