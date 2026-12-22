import { Injectable } from "@nestjs/common";

import type { OneOffBuyer as OneOffBuyerRow } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ONE_OFF_BUYER_KINDS,
  ONE_OFF_LEDGER_CHOICES,
  type OneOffBuyer,
  type OneOffBuyerState,
} from "../domain/entities/one-off-buyer.js";
import {
  OneOffBuyerRepository,
  OneOffBuyerSearch,
  OneOffBuyersReader,
  type ManualOneOffBuyer,
  type OneOffBuyerSearchQuery,
} from "../domain/ports/one-off-buyer.repository.js";

function stateOf(row: OneOffBuyerRow): OneOffBuyerState {
  const kind = ONE_OFF_BUYER_KINDS.find((known) => known === row.kind);
  const ledgerChoice = ONE_OFF_LEDGER_CHOICES.find((known) => known === row.ledgerChoice);
  if (kind === undefined) {
    throw new CorruptedRecordError("one_off_buyer.kind");
  }
  if (ledgerChoice === undefined) {
    throw new CorruptedRecordError("one_off_buyer.ledger_choice");
  }
  return { ...row, kind, ledgerChoice };
}

@Injectable()
export class PrismaOneOffBuyerRepository extends OneOffBuyerRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(buyer: OneOffBuyer): Promise<void> {
    const state = buyer.toState();
    await this.prisma.oneOffBuyer.create({
      data: { ...state, addressLines: [...state.addressLines] },
    });
  }
}

@Injectable()
export class PrismaOneOffBuyersReader extends OneOffBuyersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.oneOffBuyer.findMany({ where: { id: { in: [...ids] } } });
    return rows.map(stateOf);
  }
}

@Injectable()
export class PrismaOneOffBuyerSearch extends OneOffBuyerSearch {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byName(query: OneOffBuyerSearchQuery): Promise<readonly ManualOneOffBuyer[]> {
    const rows = await this.prisma.oneOffBuyer.findMany({
      where: {
        ledgerChoice: { not: "retail" },
        name: { contains: query.text, mode: "insensitive" },
        ...(query.legalEntityId === undefined ? {} : { legalEntityId: query.legalEntityId }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit,
    });
    return rows
      .map(stateOf)
      .flatMap(({ ledgerChoice, ...buyer }) =>
        ledgerChoice === "retail" ? [] : [{ ...buyer, ledgerChoice }],
      );
  }
}
