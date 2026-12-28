import { Injectable } from "@nestjs/common";

import { randomShortCode } from "../../../platform/id/random-short-code.js";
import { PartyCodes } from "../domain/ports/party-codes.js";

@Injectable()
export class RandomPartyCodes extends PartyCodes {
  next(): string {
    return randomShortCode();
  }
}
