import { ActivateCompanyByStaffCommand } from "../../lafoliecoffee/account/application/commands/activate-company.command.js";
import {
  AddDeliveryAddressCommand,
  SaveBillingAddressCommand,
  UpdateDeliveryAddressCommand,
} from "../../lafoliecoffee/account/application/commands/address-commands.js";
import { AddDeliveryStepCommand } from "../../lafoliecoffee/account/application/commands/delivery-procedure-commands.js";
import { CreateCompanyCommand } from "../../lafoliecoffee/account/application/commands/create-company.command.js";
import { GrantTermsCommand } from "../../lafoliecoffee/account/application/commands/grant-terms.command.js";
import { UpdateMyProfileCommand } from "../../lafoliecoffee/account/application/commands/update-my-profile.command.js";
import { runWithRequestContext } from "../../platform/context/request-context.store.js";
import { newTraceId } from "../../platform/context/trace-context.js";
import { CompanyStatus, DeferredTerm, UserStatus } from "../../platform/database/client/client.js";
import type { ClientContext } from "./client.seed.js";
import { acceptSeededFounders } from "./seeded-founders.seed.js";
import { randomUUID } from "node:crypto";

/**
 * **Les voisins du client de référence** — pour que demain ait TROIS clients
 * et aujourd'hui CINQ, et non des commandes d'une même maison (Hugo,
 * 2026-09-28).
 *
 * Une Supervision qui ne montre qu'un client ne montre rien de ce qu'elle sait
 * faire : la recherche qui surligne une commande et SES produits, la file qui
 * mêle deux comptoirs et une livraison. Il faut des maisons différentes, avec
 * des paniers différents.
 *
 * Semés par les mêmes gestes que le client de référence — déclaration,
 * facturation, livraison, terme mensuel, activation par la porte —, mais sans
 * RIB, sans contact ni habitude : ils commandent, et c'est tout ce qu'on leur
 * demande. Le terme mensuel compte : sans lui, leurs commandes attendraient un
 * règlement, et une commande en attente n'est produite pour personne.
 *
 * ⚠️ Leur `auth0Sub` est fictif (`seed|…`) : personne ne s'y connecte. Ce sont
 * des clients qu'on REGARDE depuis le back-office.
 */
export interface NeighbourClient {
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly formeJuridique: string;
  readonly siret: string;
  readonly vatNumber: string;
  readonly person: {
    readonly auth0Sub: string;
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly phone: string;
  };
  readonly address: {
    readonly ligne1: string;
    readonly codePostal: string;
    readonly ville: string;
  };
  /** Le point GPS de la livraison — le scénario de tournées de Hugo (2026-09-29). */
  readonly gps: { readonly lat: number; readonly lng: number };
  /**
   * Les consignes du carnet quand elles s'écartent du défaut des voisins
   * ({@link DEFAULT_SITE}) — les clients de la journée de livraison en portent
   * (`delivery-clients.seed.ts`).
   */
  readonly site?: DeliverySite;
}

/** Les consignes d'une adresse de livraison, et sa procédure s'il y en a une. */
export interface DeliverySite {
  /**
   * Les échéances préférées du carnet, tous les jours, de la plus tôt à la plus
   * tard ; `null` = aucune convenue. La démo est en échéance (Hugo, 2026-10-04).
   */
  readonly deadlines: readonly [string, ...string[]] | null;
  /**
   * Des **créneaux** convenus, tous les jours : l'adresse passe alors en mode
   * créneau (`windowMode: "slot"`), et `deadlines` doit être `null`. Absent :
   * mode de la plateforme, sans créneau. Un client pro ne commande qu'un
   * créneau inscrit (2026-10-12) — d'où ce champ (2026-10-14).
   */
  readonly slots?: readonly { readonly start: string; readonly end: string }[];
  readonly note: string;
  readonly contact: {
    readonly prenom: string;
    readonly nom: string;
    readonly telephone: string;
  } | null;
  /** `true` exige un contact : le contrat refuse une signature sans personne pour signer. */
  readonly signatureRequired: boolean | null;
  /** Les étapes de la procédure de livraison, dans l'ordre — sans photo. */
  readonly steps: readonly { readonly title: string; readonly body: string }[];
}

/** Ce que les voisins portent depuis toujours : avant 09:00, sans consigne. */
const DEFAULT_SITE: DeliverySite = {
  deadlines: ["09:00"],
  note: "",
  contact: null,
  signatureRequired: null,
  steps: [],
};

/** SIRET et TVA intracommunautaire VALIDES (clé de Luhn, clé TVA du SIREN). */
export const NEIGHBOURS: readonly NeighbourClient[] = [
  {
    raisonSociale: "SARL Chez Marmotte",
    enseigne: "Le Petit Chaudron",
    // Deux échéances le même jour : le pain du matin, le service de midi
    // (Hugo, 2026-10-03). Ses commandes disent donc laquelle.
    site: { ...DEFAULT_SITE, deadlines: ["07:30", "11:00"] },
    formeJuridique: "SARL",
    siret: "91234567500017",
    vatNumber: "FR65912345675",
    person: {
      auth0Sub: "seed|chez-marmotte",
      email: "contact@petit-chaudron.test",
      firstName: "Léa",
      lastName: "Rochon",
      phone: "06 21 34 55 90",
    },
    address: { ligne1: "12 rue de la Poste", codePostal: "73150", ville: "Val d'Isère" },
    gps: { lat: 45.4496, lng: 6.9787 },
  },
  {
    raisonSociale: "SAS Hôtellerie du Lac",
    enseigne: "Hôtel Le Lac Blanc",
    // Le petit-déjeuner, puis le dîner : deux échéances, ses commandes choisissent.
    site: { ...DEFAULT_SITE, deadlines: ["09:00", "18:00"] },
    formeJuridique: "SAS",
    siret: "88765432500018",
    vatNumber: "FR65887654325",
    person: {
      auth0Sub: "seed|hotel-lac-blanc",
      email: "economat@lac-blanc.test",
      firstName: "Marc",
      lastName: "Vuillet",
      phone: "06 44 18 72 03",
    },
    address: {
      ligne1: "Charmettoger, Arc 1800",
      codePostal: "73700",
      ville: "Bourg-Saint-Maurice",
    },
    gps: { lat: 45.5734, lng: 6.7788 },
  },
  {
    raisonSociale: "SARL Les Grangettes",
    enseigne: "Café des Grangettes",
    formeJuridique: "SARL",
    siret: "83456712500010",
    vatNumber: "FR49834567125",
    person: {
      auth0Sub: "seed|cafe-grangettes",
      email: "bonjour@cafe-grangettes.test",
      firstName: "Inès",
      lastName: "Bochet",
      phone: "06 58 91 23 40",
    },
    address: { ligne1: "Grande Rue", codePostal: "73700", ville: "Bourg-Saint-Maurice" },
    gps: { lat: 45.6186, lng: 6.7695 },
  },
  {
    raisonSociale: "SAS Refuge du Fond",
    enseigne: "Le Refuge du Fond",
    formeJuridique: "SAS",
    siret: "79812345100014",
    vatNumber: "FR55798123451",
    person: {
      auth0Sub: "seed|refuge-du-fond",
      email: "cuisine@refuge-du-fond.test",
      firstName: "Paul",
      lastName: "Genoud",
      phone: "06 77 02 64 15",
    },
    address: { ligne1: "Route du Fornet", codePostal: "73150", ville: "Val d'Isère" },
    gps: { lat: 45.4503, lng: 7.0111 },
  },
];

/** Qui active, au journal — le même auteur que le semis du client de référence. */
const SEED_STAFF_SUB = "seed|dev";

/** Idempotent par raison sociale : une maison déjà semée est laissée telle quelle. */
export async function seedNeighbourClients(context: ClientContext): Promise<void> {
  await seedFictiveClients(context, NEIGHBOURS);
}

/**
 * **Sème des clients fictifs**, chacun par les gestes du client de référence.
 *
 * Exportée pour la journée de livraison (`delivery-clients.seed.ts`) : onze
 * maisons de plus, semées par le MÊME chemin — une copie de ce chemin
 * dériverait au premier durcissement de la porte d'activation, et ce serait
 * alors le semis de livraison seul qui cesserait de l'éprouver.
 *
 * Idempotent par raison sociale : une maison déjà semée est laissée telle quelle
 * — sauf si elle est restée **en attente**. Des maisons `pending` que le
 * passage suivant sautait pour toujours étaient comptées comme particuliers, et
 * leurs livraisons tombaient sur « la livraison n'est pas proposée pour cet
 * espace » (constaté le 2026-09-30, treize maisons sur quinze). La cause n'était
 * pas un semis interrompu : la résolution du NAF, en tâche de fond, réécrivait
 * la société entière chargée AVANT l'activation (corrigé le 2026-10-01, elle
 * n'écrit plus que le NAF). La reprise reste : un semis réellement interrompu
 * laisse le même état.
 */
export async function seedFictiveClients(
  context: ClientContext,
  clients: readonly NeighbourClient[],
): Promise<void> {
  // AVANT les maisons déjà semées : `refreshSite` agit en leur nom, et un
  // rattachement expiré le refusait (« Entreprise introuvable », 2026-11-01).
  await acceptSeededFounders(context);
  for (const client of clients) {
    const existing = await context.prisma.company.findFirst({
      where: { raisonSociale: client.raisonSociale },
      select: { id: true, status: true },
    });
    if (existing === null) {
      await seedNeighbour(context, client);
      continue;
    }
    if (existing.status === CompanyStatus.pending) {
      await activate(context, existing.id);
      console.log(`✓ Client voisin « ${client.enseigne} » resté en attente — activé.`);
    }
    await refreshSite(context, existing.id, client);
  }
  // APRÈS les créations : les fondateurs qu'on vient de semer.
  await acceptSeededFounders(context);
}

async function seedNeighbour(context: ClientContext, neighbour: NeighbourClient): Promise<void> {
  const { prisma, commands, now } = context;
  const { person, address } = neighbour;
  // La personne s'écrit en base, comme pour le client de référence : aucune
  // commande ne crée un utilisateur sans jeton. Son PROFIL passe par la sienne.
  const userId =
    (await prisma.user.findUnique({ where: { auth0Sub: person.auth0Sub } }))?.id ??
    (
      await prisma.user.create({
        data: { auth0Sub: person.auth0Sub, email: person.email, status: UserStatus.active },
        select: { id: true },
      })
    ).id;

  const companyId = await asCustomer(now, userId, async () => {
    await commands.execute(
      new UpdateMyProfileCommand(
        userId,
        person.auth0Sub,
        person.firstName,
        person.lastName,
        person.email,
        person.phone,
      ),
    );
    const id = await commands.execute<CreateCompanyCommand, string>(
      new CreateCompanyCommand(
        userId,
        neighbour.raisonSociale,
        neighbour.enseigne,
        neighbour.formeJuridique,
        neighbour.siret,
        "",
        neighbour.vatNumber,
        randomUUID(),
      ),
    );
    const postal = { ligne2: "", pays: "France", ...address };
    await commands.execute(
      new SaveBillingAddressCommand(userId, id, { label: "Siège", ...postal }),
    );
    const site = neighbour.site ?? DEFAULT_SITE;
    const addressId = await commands.execute<AddDeliveryAddressCommand, string>(
      new AddDeliveryAddressCommand(
        userId,
        id,
        {
          label: neighbour.enseigne,
          ...postal,
          isDefault: true,
          specs: siteSpecs(neighbour),
        },
        randomUUID(),
      ),
    );
    // La procédure par la commande du gestionnaire, étape par étape, sans
    // photo : c'est le chemin de l'écran, et le seul qui en tient l'ordre.
    for (const step of site.steps) {
      await commands.execute(
        new AddDeliveryStepCommand(userId, id, addressId, step, null, randomUUID()),
      );
    }
    return id;
  });

  await activate(context, companyId);
  console.log(`✓ Client voisin « ${neighbour.enseigne} » semé et activé.`);
}

/** Les réglages de livraison de l'adresse du client, tels que le semis les décrit. */
function siteSpecs(neighbour: NeighbourClient) {
  const site = neighbour.site ?? DEFAULT_SITE;
  return {
    note: site.note,
    ...(site.slots === undefined ? {} : { windowMode: "slot" as const }),
    slotList: { mode: "everyday" as const, slots: [...(site.slots ?? [])] },
    deadlines:
      site.deadlines === null ? null : { mode: "everyday" as const, times: [...site.deadlines] },
    deliveryContact: site.contact,
    gps: neighbour.gps,
    signatureRequired: site.signatureRequired,
  };
}

/**
 * Réaligne l'adresse par défaut d'un client DÉJÀ semé sur sa description.
 *
 * Un client existant n'était jamais resemé : une base semée avant les
 * échéances gardait des adresses sans échéance, et la passation refusait
 * ensuite chaque livraison sans heure (constaté le 2026-10-05). Par la
 * commande du client, comme à la création : le carnet garde ses invariants.
 */
async function refreshSite(
  { prisma, commands, now }: ClientContext,
  companyId: string,
  neighbour: NeighbourClient,
): Promise<void> {
  const address = await prisma.address.findFirst({
    where: { companyId, kind: "delivery", isDefault: true },
  });
  const user = await prisma.user.findUnique({
    where: { auth0Sub: neighbour.person.auth0Sub },
    select: { id: true },
  });
  if (address === null || user === null) {
    return;
  }
  await asCustomer(now, user.id, () =>
    commands.execute(
      new UpdateDeliveryAddressCommand(user.id, companyId, address.id, {
        label: address.label,
        ligne1: address.ligne1,
        ligne2: address.ligne2,
        codePostal: address.codePostal,
        ville: address.ville,
        pays: address.pays,
        isDefault: true,
        specs: siteSpecs(neighbour),
      }),
    ),
  );
}

/** Le terme mensuel, puis la porte d'activation — les gestes du staff. */
async function activate({ commands, now }: ClientContext, companyId: string): Promise<void> {
  await asStaff(now, async () => {
    await commands.execute(
      new GrantTermsCommand(companyId, [DeferredTerm.monthly], SEED_STAFF_SUB, "sepa_debit"),
    );
    await commands.execute(new ActivateCompanyByStaffCommand(companyId, SEED_STAFF_SUB));
  });
}

function asCustomer<T>(now: Date, userId: string, run: () => Promise<T>): Promise<T> {
  return runWithRequestContext(
    { now, traceId: newTraceId(), actor: { type: "customer", id: userId } },
    run,
  );
}

function asStaff<T>(now: Date, run: () => Promise<T>): Promise<T> {
  return runWithRequestContext(
    { now, traceId: newTraceId(), actor: { type: "staff", id: SEED_STAFF_SUB } },
    run,
  );
}
