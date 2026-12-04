import { Injectable } from "@nestjs/common";

import { StaffAuthorIndex } from "./directory/infrastructure/staff-author-index.js";
import { StaffAccessCache } from "./permissions/staff-access-cache.port.js";
import { PrismaStaffAccessResolver } from "./permissions/prisma-staff-access.resolver.js";

/**
 * Ce qu'un geste sur une fiche ou un rôle fait oublier : l'accès résolu de
 * chaque personne, et l'index des auteurs, qui porte nom et rôle. Les deux se
 * périment par les mêmes gestes ; un seul port les oublie ensemble.
 */
@Injectable()
export class StaffCaches extends StaffAccessCache {
  constructor(
    private readonly access: PrismaStaffAccessResolver,
    private readonly authors: StaffAuthorIndex,
  ) {
    super();
  }

  forgetAll(): void {
    this.access.forgetAll();
    this.authors.forgetAll();
  }
}
