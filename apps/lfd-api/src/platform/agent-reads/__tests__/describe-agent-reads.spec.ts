import { Body, Controller, Get, Header, Param, Post, Query, Res } from "@nestjs/common";
import { z } from "zod";

import {
  AdminSelfSurface,
  AdminSurface,
  RequireAnyPermission,
} from "../../auth/admin-surface.decorator.js";
import { flagFilter, idFilter } from "../../shared/http/query-filters.js";
import { ZodQuery } from "../../shared/http/zod-body.pipe.js";
import { AgentRead } from "../agent-read.decorator.js";
import { describeAgentReads } from "../describe-agent-reads.js";
import { NotForAgent } from "../not-for-agent.decorator.js";

const filters = z
  .object({ companyId: idFilter.optional(), all: flagFilter })
  .transform((value) => value);

@Controller("things")
@AdminSurface("b2b_orders", "b2b_companies")
class ThingsController {
  @Get()
  @AgentRead("Les choses, par client")
  list(@Query(new ZodQuery(filters)) query: unknown): unknown {
    return query;
  }

  @Get(":id/lines")
  @RequireAnyPermission("b2b_accounting:read")
  lines(@Param("id") id: string): string {
    return id;
  }

  @Get("traced")
  @NotForAgent("écrit une trace")
  traced(): void {}

  @Get("file.pdf")
  file(@Res() response: unknown): unknown {
    return response;
  }

  @Get("export.csv")
  @Header("Content-Type", "text/csv")
  export(): string {
    return "";
  }

  @Post()
  create(@Body() body: unknown): unknown {
    return body;
  }
}

@Controller("admin/me")
@AdminSelfSurface()
class MeController {
  @Get()
  me(): void {}
}

@Controller("shop")
class CustomerController {
  @Get()
  shop(): void {}
}

describe("describeAgentReads", () => {
  const reads = describeAgentReads([
    { controller: ThingsController, prefix: "/pim" },
    { controller: MeController, prefix: "" },
    { controller: CustomerController, prefix: "" },
  ]);

  it("garde les seules lectures de l'équipe, sans fichier ni lecture qui écrit", () => {
    expect(reads.map(({ path }) => path)).toEqual([
      "/admin/me",
      "/pim/things",
      "/pim/things/:id/lines",
    ]);
  });

  it("dit le droit que le garde exigera", () => {
    expect(reads.map(({ permissions }) => permissions)).toEqual([
      [],
      ["b2b_orders:read", "b2b_companies:read"],
      ["b2b_accounting:read"],
    ]);
  });

  it("décrit les filtres par le schéma que la route applique, côté saisie", () => {
    expect(reads.find(({ path }) => path === "/pim/things")).toMatchObject({
      handler: "ThingsController.list",
      description: "Les choses, par client",
      filters: {
        type: "object",
        properties: {
          companyId: { type: "string", minLength: 1 },
          all: { type: "string", enum: ["true", "false"], default: "false" },
        },
      },
    });
    expect(reads.find(({ path }) => path === "/admin/me")?.filters).toBeNull();
  });
});
