import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { PreorderDesk, type PreorderToPlace } from "../../channels/preorder.desk.js";
import { PlacePreorderCommand } from "./place-preorder.js";

/** Le comptoir publié : son unité de travail rejoint celle de l'appelant. */
@Injectable()
export class BusPreorderDesk extends PreorderDesk {
  constructor(private readonly commands: CommandBus) {
    super();
  }

  place(preorder: PreorderToPlace, expiresAt: Date | null): Promise<void> {
    return this.commands.execute<PlacePreorderCommand, void>(
      new PlacePreorderCommand(preorder, expiresAt),
    );
  }
}
