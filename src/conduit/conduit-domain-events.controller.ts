import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { SkipCsrf } from '../auth/decorators/skip-csrf.decorator';
import { ClientsRepository } from '../clients/repositories/clients.repository';
import { EVENT_TYPES } from '../common/events/constants/event.types';
import { EventBusService } from '../common/events/event.service';
import { SafeCacheService } from '../infrastructure/redis/safe-cache.service';
import { ConduitDomainEventDto } from './dto/conduit-domain-event.dto';
import { ConduitEventsWebhookSignatureGuard } from './guards/conduit-events-webhook-signature.guard';
import { parseReceiptContact } from './verification/receipt-alerts.service';
import { eventOf, validated } from './webhook-payload';

const LIMIT_PER_MINUTE = 600;
const SEEN_TTL_SECONDS = 24 * 60 * 60;

const DOMAIN_EVENTS = new Set([
  'conversation.stalled',
  'connection.status',
  'handoff.claimed',
]);

/**
 * Eventos de Conduit sobre lo que pasa en las conversaciones. Solo avisan al
 * equipo o dejan constancia: nunca cambian citas ni datos de clientas.
 */
@Controller({ path: 'integrations/conduit/events', version: '1' })
export class ConduitDomainEventsController {
  private readonly logger = new Logger(ConduitDomainEventsController.name);

  constructor(
    private readonly clients: ClientsRepository,
    private readonly eventBus: EventBusService,
    private readonly cache: SafeCacheService,
  ) {}

  @Public()
  @SkipCsrf()
  @UseGuards(ConduitEventsWebhookSignatureGuard)
  @Throttle({ default: { limit: LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(200)
  @Post()
  async receive(@Body() body: unknown) {
    if (!DOMAIN_EVENTS.has(eventOf(body))) {
      return { received: true, ignored: true };
    }
    const { id, event, data } = await validated(ConduitDomainEventDto, body);

    if (event === 'connection.status') {
      this.logger.log(
        `Conexión de WhatsApp: ${data.previousStatus ?? '?'} → ${data.status ?? '?'}`,
      );
      return { received: true };
    }
    if (event === 'handoff.claimed') {
      this.logger.log(
        `El equipo tomó el traspaso de la conversación ${data.conversationId ?? '?'}`,
      );
      return { received: true };
    }
    return this.stalled(id, data.contact, data.conversationId);
  }

  private async stalled(
    eventId: string,
    address: string | undefined,
    conversationId: string | undefined,
  ) {
    const contact = parseReceiptContact(address);
    if (!contact) {
      this.logger.warn(
        `Mensaje sin responder sin contacto (conversación ${conversationId ?? '?'}): revisa includeContactData en Conduit.`,
      );
      return { received: true, ignored: true };
    }

    const seenKey = `conduit:domain-event:${eventId}`;
    if (
      (await this.cache.setIfAbsent(seenKey, true, SEEN_TTL_SECONDS)) === false
    ) {
      return { received: true, duplicate: true };
    }

    let notified = false;
    try {
      const client = contact.phone
        ? await this.clients.findByPhone(contact.phone)
        : null;
      const results = await this.eventBus.publishAsync(
        EVENT_TYPES.CONDUIT_CHAT_STALLED,
        {
          phone: contact.phone,
          // Solo dígitos, como en el resto de avisos de LID.
          lid: contact.phone ? null : contact.key.replace('lid:', ''),
          clientName: client?.name ?? null,
          eventId,
        },
      );
      notified = results.some(Boolean);
    } finally {
      // Sin aviso no se da por visto: el reintento de Conduit debe procesarlo.
      if (!notified) await this.cache.delete(seenKey);
    }
    if (!notified) {
      throw new ServiceUnavailableException('No se pudo avisar al equipo');
    }
    return { received: true };
  }
}
