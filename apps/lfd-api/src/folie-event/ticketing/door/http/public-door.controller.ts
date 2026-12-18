import type {
  FolieEventDoorOpenedView,
  FolieEventDoorPassView,
} from "../application/door-access.views.js";
import type {
  FolieEventDoorChangesView,
  FolieEventDoorSessionView,
  FolieEventDoorTicketView,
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
import { LoadDoorSessionQuery } from "../application/load-door-session.js";
import { OpenDoorAccessCommand } from "../application/open-door-access.js";
import type { DoorPass } from "../application/resolve-door-pass.js";
import { SearchDoorTicketsQuery } from "../application/search-door-tickets.js";
import type { DoorScope } from "../domain/door-roster.js";
import { CurrentDoorPass, DoorAccessGuard, DoorRight } from "./door-access.guard.js";
import {
  doorChangesQuerySchema,
  doorSearchQuerySchema,
  openDoorSchema,
  type DoorChangesQuery,
  type DoorSearchQuery,
  type OpenDoorBody,
} from "./door-payloads.js";

/** Par IP : de quoi ouvrir les téléphones d'une entrée, pas de quoi essayer des codes. */
const OPENINGS_PER_IP = 10;
/** Par IP : un téléphone qui charge et envoie souvent, pas un essai de jetons à la chaîne. */
const REQUESTS_PER_IP = 120;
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

  /** Un billet par son code ou par une partie du nom, en ligne. */
  @Get("search")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  @DoorRight("scan")
  search(
    @CurrentDoorPass() pass: DoorPass,
    @Query(new ZodQuery(doorSearchQuerySchema)) query: DoorSearchQuery,
  ): Promise<readonly FolieEventDoorTicketView[]> {
    return this.queries.execute<SearchDoorTicketsQuery, readonly FolieEventDoorTicketView[]>(
      new SearchDoorTicketsQuery(scopeOf(pass), query.q),
    );
  }
}

/** Le mur : la société et la séance de l'accès, jamais celles de la requête. */
function scopeOf({ legalEntityId, sessionId }: DoorPass): DoorScope {
  return { legalEntityId, sessionId };
}
