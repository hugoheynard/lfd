import type { Provider, Type } from "@nestjs/common";

import { DeliverEventMessagesHandler } from "./application/deliver-event-messages.js";
import { GetMessageAudienceHandler } from "./application/get-message-audience.js";
import { ListEventMessagesHandler } from "./application/list-event-messages.js";
import { MessageSession } from "./application/message-session.js";
import { SendEventMessageHandler } from "./application/send-event-message.js";
import { SendTestMessageHandler } from "./application/send-test-message.js";
import { EventMessageRepository } from "./domain/ports/event-message.repository.js";
import { MessageAudience } from "./domain/ports/message-audience.js";
import { SentMessagesReader } from "./domain/ports/sent-messages.reader.js";
import { AdminEventMessagesController } from "./http/admin-event-messages.controller.js";
import { MessageSweepController } from "./http/message-sweep.controller.js";
import { PrismaEventMessageRepository } from "./infrastructure/prisma-event-message.repository.js";
import { PrismaMessageAudience } from "./infrastructure/prisma-message-audience.js";
import { PrismaSentMessagesReader } from "./infrastructure/prisma-sent-messages.reader.js";

/** **Écrire aux inscrits**, rangé à part pour que le module reste lisible. */
export const MESSAGE_CONTROLLERS: readonly Type[] = [
  AdminEventMessagesController,
  MessageSweepController,
];

export const MESSAGE_PROVIDERS: readonly Provider[] = [
  { provide: EventMessageRepository, useClass: PrismaEventMessageRepository },
  { provide: MessageAudience, useClass: PrismaMessageAudience },
  { provide: SentMessagesReader, useClass: PrismaSentMessagesReader },
  MessageSession,
  SendEventMessageHandler,
  SendTestMessageHandler,
  DeliverEventMessagesHandler,
  GetMessageAudienceHandler,
  ListEventMessagesHandler,
];
