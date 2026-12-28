import type {
  FolieEventDoorOpenedView,
  FolieEventDoorPassView,
} from "../application/door-access.views.js";
import type { DoorPassageResult } from "../application/record-door-passages.js";
import {
  noDoorChanges,
  type FolieEventDoorChangesView,
  type FolieEventDoorPassagesView,
  type FolieEventDoorFoundTicketView,
  type FolieEventDoorSessionView,
  type FolieEventDoorTablesView,
} from "../application/door-session.views.js";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { ListDoorChangesQuery } from "../application/list-door-changes.js";
import { ListDoorTablesQuery } from "../application/list-door-tables.js";
import { LoadDoorSessionQuery } from "../application/load-door-session.js";
import { OpenDoorAccessCommand } from "../application/open-door-access.js";
import {
  RecordDoorPassagesCommand,
  type SentPassage,
} from "../application/record-door-passages.js";
import type { DoorPass } from "../application/resolve-door-pass.js";
import { SearchDoorTicketsQuery } from "../application/search-door-tickets.js";
import type { DoorScope } from "../domain/door-roster.js";
import { CurrentDoorPass, DoorAccessGuard, DoorRight } from "./door-access.guard.js";
import {
  doorChangesQuerySchema,
  doorPassagesSchema,
  doorSearchQuerySchema,
  openDoorSchema,
  type DoorChangesQuery,
  type DoorPassagesBody,
  type DoorSearchQuery,
  type OpenDoorBody,
} from "./door-payloads.js";

/** Par IP : de quoi ouvrir les téléphones d'une entrée, pas de quoi essayer des codes. */
const OPENINGS_PER_IP = 10;
/**
 * Par IP et par route : tous les téléphones d'un lieu partagent une adresse, et
 * chacun fait au plus une douzaine d'envois par minute. La bordure coupe une
 * adresse à 300 par minute toutes routes confondues (`wrangler.jsonc`, vérifié
 * le 2026-12-23) : plus haut ici ne servirait à rien.
 */
const REQUESTS_PER_IP = 300;
const MINUTE_MS = 60_000;

/**
 * **La porte**, sous `/folie-event/door` (`plan-e3.md`, § 7.2) : sans compte,
 * un téléphone tenu par un jeton d'appareil. `open` échange le code
 * d'ouverture contre ce jeton ; les autres routes passent par
 * {@link DoorAccessGuard}. Aucune réponse ne porte d'e-mail, et `no-store` :
 * rien ne se garde dans un cache.
 */
@Controller("door")
@Public()
export class PublicDoorController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Un code faux, déjà lu ou expiré répond le même 404. */
  @Post("open")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: OPENINGS_PER_IP, ttl: MINUTE_MS } })
  @Idempotent(
    "par nature : l'ouverture s'écrit sous condition (UPDATE … WHERE opened_at IS NULL) ; rejouée, elle répond 404 et n'écrit rien",
  )
  open(@Body(new ZodBody(openDoorSchema)) body: OpenDoorBody): Promise<FolieEventDoorOpenedView> {
    return this.commands.execute<OpenDoorAccessCommand, FolieEventDoorOpenedView>(
      new OpenDoorAccessCommand(body.code),
    );
  }

  /** Ce que le jeton ouvre, à cet instant : l'éprouve avant de charger la séance. */
  @Get("access")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  access(@CurrentDoorPass() pass: DoorPass): FolieEventDoorPassView {
    return {
      label: pass.label,
      canScan: pass.rights.scan,
      canDeposit: pass.rights.deposit,
      scanUntil: pass.scanUntil.toISOString(),
      depositUntil: pass.depositUntil.toISOString(),
    };
  }

  /**
   * La séance chargée sur le téléphone : billets sans e-mail, clés publiques,
   * curseur. 503 tant que les clés du QR ne sont pas posées.
   */
  @Get("session")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("scan")
  @UseInterceptors(TicketingKeysMissingInterceptor)
  session(@CurrentDoorPass() pass: DoorPass): Promise<FolieEventDoorSessionView> {
    return this.queries.execute<LoadDoorSessionQuery, FolieEventDoorSessionView>(
      new LoadDoorSessionQuery(scopeOf(pass)),
    );
  }

  /** La table et la place de chaque billet placé ; à relire quand le plan bouge. */
  @Get("tables")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("scan")
  tables(@CurrentDoorPass() pass: DoorPass): Promise<FolieEventDoorTablesView> {
    return this.queries.execute<ListDoorTablesQuery, FolieEventDoorTablesView>(
      new ListDoorTablesQuery(scopeOf(pass)),
    );
  }

  /** Les billets changés depuis le curseur, par page. */
  @Get("changes")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("scan")
  changes(
    @CurrentDoorPass() pass: DoorPass,
    @Query(new ZodQuery(doorChangesQuerySchema)) query: DoorChangesQuery,
  ): Promise<FolieEventDoorChangesView> {
    return this.queries.execute<ListDoorChangesQuery, FolieEventDoorChangesView>(
      new ListDoorChangesQuery(scopeOf(pass), query.since),
    );
  }

  /**
   * Un lot de passages, 500 au plus. Rejoué, il ne compte rien deux fois et
   * rend les mêmes classements. Accepté jusqu'à la fin du dépôt, même la
   * séance finie : les passages faits ont eu lieu. La séance finie, la réponse
   * ne porte plus que les classements.
   */
  @Post("passages")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("deposit")
  @UseInterceptors(TicketingKeysMissingInterceptor)
  @Idempotent(
    "par nature : chaque passage porte son identifiant, et l'écriture fait ON CONFLICT DO NOTHING sur (accès, identifiant) ; rejoué, le lot rend les classements déjà écrits",
  )
  async passages(
    @CurrentDoorPass() pass: DoorPass,
    @Body(new ZodBody(doorPassagesSchema)) body: DoorPassagesBody,
  ): Promise<FolieEventDoorPassagesView> {
    const { accessId, legalEntityId, sessionId, createdAt, scanUntil } = pass;
    const results = await this.commands.execute<
      RecordDoorPassagesCommand,
      readonly DoorPassageResult[]
    >(
      new RecordDoorPassagesCommand(
        { accessId, legalEntityId, sessionId, createdAt, scanUntil },
        body.passages.map(sentOf),
      ),
    );
    // Déposer ne donne rien à lire : les changements portent des noms.
    const changes = pass.rights.scan
      ? await this.queries.execute<ListDoorChangesQuery, FolieEventDoorChangesView>(
          new ListDoorChangesQuery(scopeOf(pass), body.since),
        )
      : noDoorChanges(body.since);
    return { results, changes };
  }

  /** Un billet par son code ou par une partie du nom, en ligne. */
  @Get("search")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("scan")
  search(
    @CurrentDoorPass() pass: DoorPass,
    @Query(new ZodQuery(doorSearchQuerySchema)) query: DoorSearchQuery,
  ): Promise<readonly FolieEventDoorFoundTicketView[]> {
    return this.queries.execute<SearchDoorTicketsQuery, readonly FolieEventDoorFoundTicketView[]>(
      new SearchDoorTicketsQuery(scopeOf(pass), query.q),
    );
  }
}

/** Le billet par son QR ou par son identifiant : la forme reçue, sans le nom du champ absent. */
function sentOf(passage: DoorPassagesBody["passages"][number]): SentPassage {
  const { clientId, deviceAt } = passage;
  if ("qr" in passage) {
    return { clientId, deviceAt, kind: "ticket_entry", ticket: { qr: passage.qr } };
  }
  if ("ticketId" in passage) {
    return { clientId, deviceAt, kind: "ticket_entry", ticket: { ticketId: passage.ticketId } };
  }
  return { clientId, deviceAt, kind: passage.kind };
}

/** Le mur : la société et la séance de l'accès, jamais celles de la requête. */
function scopeOf({ legalEntityId, sessionId }: DoorPass): DoorScope {
  return { legalEntityId, sessionId };
}
