import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Controller, Get, Post, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";

import { AppConfig } from "../../config/app-config.js";
import { AdminAuthGuard } from "../admin-auth.guard.js";
import { AdminTokenVerifier } from "../admin-token.verifier.js";
import {
  AdminSurface,
  RequireAlsoPermission,
  RequirePermission,
} from "../admin-surface.decorator.js";
import { StaffAccessGuard } from "../staff-access.guard.js";
import { StaffAccessResolver } from "../staff-access.resolver.js";

/**
 * `@RequireAlsoPermission` : une exigence AJOUTÉE à celle de la route, toutes
 * les permissions listées — un geste qui écrit chez deux métiers
 * (`plan-bibliotheque-d-achat.md`, B-D6). Même montage que
 * `staff-access.guard.spec.ts` : le vrai `@AdminSurface`, bypass de dev.
 */

const configStub = {
  adminDevBypass: (): boolean => true,
  bootstrapAdminEmail: (): string => "racine@lfc.test",
};

@Controller("admin/probe-library")
@AdminSurface("delivery_rounds")
class ProbeLibraryController {
  @Get()
  @RequireAlsoPermission("delivery_settings:read")
  read(): string {
    return "read";
  }

  @Post()
  write(): string {
    return "write";
  }

  @Post("buy")
  @RequireAlsoPermission("delivery_settings:write")
  buy(): string {
    return "buy";
  }

  @Post("explicit")
  @RequirePermission("delivery_rounds:read")
  @RequireAlsoPermission("delivery_settings:write", "b2b_orders:read")
  explicit(): string {
    return "explicit";
  }
}

async function bootWith(permissions: readonly StaffPermission[]): Promise<INestApplication<App>> {
  const resolver = {
    resolve: (): Promise<{ staffUserId: string; role: string; permissions: readonly string[] }> =>
      Promise.resolve({ staffUserId: "s1", role: "livraison", permissions }),
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [ProbeLibraryController],
    providers: [
      StaffAccessGuard,
      AdminAuthGuard,
      { provide: AppConfig, useValue: configStub },
      { provide: AdminTokenVerifier, useValue: {} },
      { provide: StaffAccessResolver, useValue: resolver },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe("StaffAccessGuard — une permission EN PLUS", () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    await app.close();
  });

  it("refuse le droit de la route seul : un droit de simulateur ne crée pas un véhicule", async () => {
    app = await bootWith(["delivery_rounds:read", "delivery_rounds:write"]);

    await request(app.getHttpServer()).post("/admin/probe-library").expect(201);
    await request(app.getHttpServer()).post("/admin/probe-library/buy").expect(403);
  });

  it("refuse le droit ajouté seul : il ne remplace pas celui de la route", async () => {
    app = await bootWith(["delivery_settings:read", "delivery_settings:write"]);

    await request(app.getHttpServer()).post("/admin/probe-library/buy").expect(403);
  });

  it("laisse passer avec les deux", async () => {
    app = await bootWith(["delivery_rounds:write", "delivery_settings:write"]);

    await request(app.getHttpServer()).post("/admin/probe-library/buy").expect(201);
  });

  it("s'ajoute à une lecture déduite du verbe", async () => {
    app = await bootWith(["delivery_rounds:read"]);
    await request(app.getHttpServer()).get("/admin/probe-library").expect(403);
    await app.close();

    app = await bootWith(["delivery_rounds:read", "delivery_settings:read"]);
    await request(app.getHttpServer()).get("/admin/probe-library").expect(200);
  });

  it("s'ajoute à une déclaration explicite, et exige TOUTES les permissions listées", async () => {
    app = await bootWith(["delivery_rounds:read", "delivery_settings:write"]);
    await request(app.getHttpServer()).post("/admin/probe-library/explicit").expect(403);
    await app.close();

    app = await bootWith(["delivery_rounds:read", "delivery_settings:write", "b2b_orders:read"]);
    await request(app.getHttpServer()).post("/admin/probe-library/explicit").expect(201);
  });
});
