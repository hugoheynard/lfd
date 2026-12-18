import { activationModeOf } from "../domain/value-objects/activation-mode.js";
import type { ChorusRoutingView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";

import { commitmentTimingOf } from "./prisma-chorus-routing.repository.js";
import { EntityIds } from "../../../legal-entities/channels/readings/entity-ids.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import { CompanyAddressReader } from "../domain/ports/company-address.reader.js";
import {
  AdminCompanyReader,
  type AdminCompanyDetailView,
  type CompanyListScope,
  type AdminCompanyView,
} from "../domain/ports/admin-company.reader.js";
import { companyWarnings } from "../domain/services/company-warnings.js";
import {
  warningInputOf,
  warningLedgerOf,
  type WarningLedger,
} from "./company-warnings.projection.js";
import { dossierPieces } from "../domain/services/dossier-pieces.js";
import { requiresVatNumber } from "../domain/value-objects/vat-liability.js";
import { isPublicFormeJuridique } from "../domain/value-objects/public-nature.js";
import { projectContacts } from "./company-contacts.projection.js";
import { holderEmailOf } from "./holder-email.projection.js";
import { CHORUS_SERVICE_SELECT, chorusServiceView } from "./chorus-service.projection.js";
import { billingCarriedAt, readHierarchy } from "./company-hierarchy.projection.js";

/** Colonnes lues pour une vue admin — partagées par la liste et la fiche. */
const COMPANY_SELECT = {
  id: true,
  reference: true,
  raisonSociale: true,
  enseigne: true,
  formeJuridique: true,
  siret: true,
  siren: true,
  vatNumber: true,
  status: true,
  grantedTerms: true,
  requestedTerm: true,
  directDebitBlockedAt: true,
  kbisFileName: true,
  kbisUploadedAt: true,
  kbisCertifiedAt: true,
  kbisCertifiedByName: true,
  kbisCertifiedByRole: true,
  kbisIssuedOn: true,
  contactPrenom: true,
  contactNom: true,
  contactFonction: true,
  contactEmail: true,
  contactTelephone: true,
  createdAt: true,
  activatedAt: true,
  activatedByStaffId: true,
  activatedByName: true,
  activatedByRole: true,
  activationMode: true,
  suspensionCause: true,
  // Préférence d'acheminement : lue sur la fiche seulement, mais si peu coûteuse
  // (trois colonnes, aucune jointure) qu'un second select ne se justifierait pas.
  archivedAt: true,
  preferredFulfillmentMethod: true,
  preferredPickupAddressId: true,
  preferredDeliveryAddressId: true,
  deliverySignatureRequired: true,
  // Une seule demande ouverte suffit à lever le drapeau ; `take: 1` évite
  // de charger l'historique juste pour un booléen.
  supportRequests: {
    where: { handledAt: null },
    select: { id: true },
    take: 1,
  },
  // Le propriétaire de l'espace : la personne qui l'administre. `take: 1` — une
  // société n'en a qu'un en pratique, et la liste n'a pas à charger l'annuaire
  // complet des membres pour afficher un nom. Le plus ancien fait foi : c'est
  // celui qui a ouvert l'espace.
  memberships: {
    where: { role: "owner" },
    orderBy: { createdAt: "asc" },
    select: { user: { select: { firstName: true, lastName: true, email: true, phone: true } } },
    take: 1,
  },
  // Deux EXISTENCES pour la galerie d'avertissements — pas deux jointures
  // complètes : `take: 1` et un seul champ. La liste doit rester une liste.
  addresses: {
    where: { kind: "billing", archivedAt: null },
    select: { id: true },
    take: 1,
  },
  mandates: {
    where: { status: "active" },
    select: { id: true },
    take: 1,
  },
  // La pièce « livraison » du x/4 (plan auto-acquisition pro, P1) : un COMPTE,
  // la relation `addresses` étant déjà prise par la facturation ci-dessus.
  _count: {
    select: { addresses: { where: { kind: "delivery", archivedAt: null } } },
  },
  declaredVia: true,
  // Les sous-comptes (sous-comptes §4) : le principal pour le badge et la
  // fiche, le suivi `billing` en cours pour les avertissements (§2.1 bis).
  groupWithoutDelivery: true,
  parentCompany: { select: { id: true, enseigne: true, status: true } },
  follows: {
    where: { aspect: "billing", validTo: null },
    select: { validFrom: true, parentId: true },
    take: 1,
  },
  // La fiche Chorus Pro (une ligne au plus) : la pièce `chorus` de la liste,
  // et la carte de la fiche.
  chorusRouting: {
    select: {
      commitmentRequired: true,
      serviceCodeRequired: true,
      defaultServiceCode: true,
      commitmentTiming: true,
      checkedOn: true,
      checkedByName: true,
      checkedByRole: true,
    },
  },
  // La fiche du service Chorus (une ligne au plus) : la carte de la fiche.
  chorusService: { select: CHORUS_SERVICE_SELECT },
} satisfies Prisma.CompanySelect;

type CompanyRow = Prisma.CompanyGetPayload<{ select: typeof COMPANY_SELECT }>;

/**
 * Lecture admin des sociétés — **cross-tenant** : `company.findMany` / `findUnique`
 * direct, **sans** partir de l'utilisateur ni de ses `memberships`. C'est le bypass
 * assumé du mur `company_id` : l'accès est gardé par l'auth staff en amont.
 *
 * Tri par ancienneté décroissante — les comptes récents (souvent en attente
 * d'activation) remontent en tête, là où le commercial agit.
 */
@Injectable()
export class PrismaAdminCompanyReader extends AdminCompanyReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly addresses: CompanyAddressReader,
    private readonly entityIds: EntityIds,
    /** L'échéance d'une invitation se juge à l'instant de la requête. */
    private readonly clock: Clock,
  ) {
    super();
  }

  async listAll(scope: CompanyListScope): Promise<readonly AdminCompanyView[]> {
    const rows = await this.prisma.company.findMany({
      // Un compte supprimé sort de la liste ; le filtre « Supprimés » ne rend
      // qu'eux. Un résilié reste listé : `archivedAt` seul, pas la fermeture.
      where: { archivedAt: scope === "archived" ? { not: null } : null },
      orderBy: { createdAt: "desc" },
      select: COMPANY_SELECT,
    });
    const now = this.clock.now();
    const ledger = await warningLedgerOf(this.prisma, this.entityIds, rows, now);
    return rows.map((row) => toView(row, now, ledger));
  }

  async byId(companyId: string): Promise<AdminCompanyDetailView | null> {
    const row = await this.prisma.company.findUnique({
      where: { id: companyId },
      // Le RIB : une existence, pour la fiche seule — la liste ne la lit pas.
      select: {
        ...COMPANY_SELECT,
        revision: true,
        bankAccount: { select: { id: true } },
        archivedByName: true,
        archiveReason: true,
      },
    });
    if (row === null) {
      return null;
    }
    // Les adresses passent par le reader dédié : la projection (créneaux
    // discriminés, défaut en tête, archivées exclues) n'est écrite qu'une fois.
    // Les accès sont lus À PART puis rapprochés par l'adresse : un contact du
    // carnet n'a pas de lien de base vers un compte, et c'est l'e-mail qui les
    // relie — la même clé humaine que le commercial a sous les yeux.
    const now = this.clock.now();
    const [addresses, book, access, hierarchy, ledger, payer] = await Promise.all([
      this.addresses.read(companyId),
      this.prisma.companyContact.findMany({
        where: { companyId },
        select: {
          id: true,
          prenom: true,
          nom: true,
          fonction: true,
          email: true,
          telephone: true,
          role: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.membership.findMany({
        where: { companyId },
        // `invitedAt` du MEMBERSHIP : la date de l'invitation à CETTE société,
        // renouvelée par un lien remis — le compteur que l'entrée lit aussi
        // (2026-10-10). Celle du compte serait fausse — la personne a pu être
        // invitée ailleurs il y a un an.
        select: {
          invitedAt: true,
          acceptedAt: true,
          user: { select: { email: true, status: true, emailVerified: true } },
        },
      }),
      readHierarchy(this.prisma, row, now),
      warningLedgerOf(this.prisma, this.entityIds, [row], now),
      this.payerOf(row, now),
    ]);
    return {
      ...toView(row, this.clock.now(), ledger),
      revision: row.revision,
      vatNumberRequired: requiresVatNumber(row.formeJuridique),
      hasBankAccount: row.bankAccount !== null,
      addresses,
      contacts: projectContacts(
        { ...row, contactEmail: holderEmailOf(row) },
        book,
        access.map((membership) => ({
          ...membership.user,
          invitedAt: membership.invitedAt,
          acceptedAt: membership.acceptedAt,
        })),
        this.clock.now(),
      ),
      activation:
        row.activatedAt === null
          ? null
          : {
              at: row.activatedAt.toISOString(),
              by:
                row.activatedByStaffId === null
                  ? null
                  : {
                      name: row.activatedByName ?? "",
                      role: row.activatedByRole ?? "",
                    },
              mode: activationModeOf(row.activationMode) ?? "manual",
            },
      suspensionCause: row.suspensionCause,
      fulfillmentPreference: {
        method: row.preferredFulfillmentMethod,
        pickupAddressId: row.preferredPickupAddressId,
        deliveryAddressId: row.preferredDeliveryAddressId,
        signatureRequired: row.deliverySignatureRequired,
      },
      hierarchy,
      chorusRouting: chorusRoutingView(row.chorusRouting),
      chorusService: chorusServiceView(row.chorusService),
      chorusServicePayerIsPublic: payer.isPublic,
      payerSettlesOnAccount: payer.settlesOnAccount,
      payerIsInHouse: payer.isInHouse,
      archivedByName: row.archivedAt === null ? null : row.archivedByName,
      archiveReason: row.archivedAt === null ? null : row.archiveReason,
    };
  }

  /**
   * Le payeur d'aujourd'hui : le principal dont la société suit la
   * facturation à `now`, sinon elle-même. Sa nature est la règle de
   * `RecordChorusServiceHandler` ; son crédit, celle de la passation
   * (`accountStanding`) — lues ici pour que l'écran n'offre pas ce que le
   * geste refuserait, ni ne cache ce qu'il accepterait.
   */
  private async payerOf(row: CompanyRow, now: Date): Promise<PayerFacts> {
    const billing = row.follows.find((follow) => follow.validFrom <= now) ?? null;
    if (billing === null) {
      return { ...payerFacts(row), isInHouse: await this.isInHouse(row.id) };
    }
    const [payer, isInHouse] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: billing.parentId },
        select: { formeJuridique: true, grantedTerms: true, directDebitBlockedAt: true },
      }),
      this.isInHouse(billing.parentId),
    ]);
    return payer === null
      ? { isPublic: false, settlesOnAccount: false, isInHouse }
      : { ...payerFacts(payer), isInHouse };
  }

  /** La période « maison » en cours du payeur : un de nos restaurants. */
  private async isInHouse(payerId: string): Promise<boolean> {
    const live = await this.prisma.payerInHouse.findFirst({
      where: { companyId: payerId, withdrawnAt: null },
      select: { id: true },
    });
    return live !== null;
  }
}

/** Ce que la fiche dit de son payeur. */
interface PayerFacts {
  readonly isPublic: boolean;
  readonly settlesOnAccount: boolean;
  readonly isInHouse: boolean;
}

/** Nature et crédit d'un payeur, depuis ses colonnes. */
function payerFacts(payer: {
  readonly formeJuridique: string;
  readonly grantedTerms: readonly string[];
  readonly directDebitBlockedAt: Date | null;
}): Omit<PayerFacts, "isInHouse"> {
  return {
    isPublic: isPublicFormeJuridique(payer.formeJuridique),
    settlesOnAccount: payer.grantedTerms.length > 0 && payer.directDebitBlockedAt === null,
  };
}

/** La fiche Chorus Pro rangée, telle que la fiche staff la montre. */
function chorusRoutingView(routing: CompanyRow["chorusRouting"]): ChorusRoutingView | null {
  if (routing === null) {
    return null;
  }
  return {
    commitmentRequired: routing.commitmentRequired,
    serviceCodeRequired: routing.serviceCodeRequired,
    defaultServiceCode: routing.defaultServiceCode,
    commitmentTiming: commitmentTimingOf(routing.commitmentTiming),
    checkedOn: routing.checkedOn.toISOString().slice(0, 10),
    checkedBy: { name: routing.checkedByName, role: routing.checkedByRole },
  };
}

/** Mappe une ligne société vers la vue admin de liste (champs propres). */
function toView(company: CompanyRow, now: Date, ledger: WarningLedger): AdminCompanyView {
  return {
    id: company.id,
    reference: company.reference,
    raisonSociale: company.raisonSociale,
    enseigne: company.enseigne,
    formeJuridique: company.formeJuridique,
    siret: company.siret,
    siren: company.siren,
    vatNumber: company.vatNumber,
    status: company.status,
    grantedTerms: company.grantedTerms,
    requestedTerm: company.requestedTerm,
    directDebitBlocked: company.directDebitBlockedAt !== null,
    activatedAt: company.activatedAt?.toISOString() ?? null,
    primaryContact: {
      id: null,
      role: null,
      firstName: company.contactPrenom,
      lastName: company.contactNom,
      fonction: company.contactFonction,
      // L'adresse du compte détenteur, la fiche à défaut (`holderEmailOf`).
      email: holderEmailOf(company),
      phone: company.contactTelephone,
    },
    kbis:
      company.kbisFileName !== null && company.kbisUploadedAt !== null
        ? {
            fileName: company.kbisFileName,
            uploadedAt: company.kbisUploadedAt.toISOString(),
            certified: company.kbisCertifiedAt !== null,
            certifiedAt: company.kbisCertifiedAt?.toISOString() ?? null,
            // La trace n'existe que si la certification existe : un nom sans
            // date ne voudrait rien dire.
            certifiedBy:
              company.kbisCertifiedAt === null
                ? null
                : {
                    name: company.kbisCertifiedByName ?? "",
                    role: company.kbisCertifiedByRole ?? "",
                  },
            issuedOn:
              company.kbisCertifiedAt === null
                ? null
                : (company.kbisIssuedOn?.toISOString().slice(0, 10) ?? null),
          }
        : null,
    owner: company.memberships[0]?.user ?? null,
    hasOpenSupportRequest: company.supportRequests.length > 0,
    createdAt: company.createdAt.toISOString(),
    warnings: companyWarnings(warningInputOf(company, now, ledger), now),
    parent:
      company.parentCompany === null
        ? null
        : { id: company.parentCompany.id, enseigne: company.parentCompany.enseigne },
    legalIdentityCarriedByParent: billingCarriedAt(company.parentCompany, company.follows, now),
    declaredVia: company.declaredVia,
    archivedAt: company.archivedAt?.toISOString() ?? null,
    piecesReached: dossierPieces({
      vatNumber: company.vatNumber,
      kbisDeposited: company.kbisUploadedAt !== null,
      hasBillingAddress: company.addresses.length > 0,
      hasDeliveryAddress: company._count.addresses > 0,
      chorusRouted: company.chorusRouting !== null,
    }),
  };
}
