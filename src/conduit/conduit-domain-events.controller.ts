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
import { SafeCacheService } from '../infrastructure/redis/safe-cache.service';
import { ConduitDomainEventDto } from './dto/conduit-domain-event.dto';
import { ConduitEventsWebhookSignatureGuard } from './guards/conduit-events-webhook-signature.guard';
import { TeamHandoffService } from './handoff/team-handoff.service';
import { parseReceiptContact } from './verification/receipt-alerts.service';
import { eventOf, validated } from './webhook-payload';

const LIMIT_PER_MINUTE = 600;
const SEEN_TTL_SECONDS = 24 * 60 * 60;

export const STALLED_REASON =
  'Tiene un mensaje sin responder desde hace un rato: el asistente no logró contestarle. Revisa el chat.';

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
    private readonly handoffs: TeamHandoffService,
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
    return this.stalled(id, data.contact);
  }

  private async stalled(eventId: string, address: string | undefined) {
    const contact = parseReceiptContact(address);
    if (!contact) return { received: true, ignored: true };

    const seenKey = `conduit:domain-event:${eventId}`;
    if (
      (await this.cache.setIfAbsent(seenKey, true, SEEN_TTL_SECONDS)) === false
    ) {
      return { received: true, duplicate: true };
    }

    let notified = false;
    try {
      notified = await this.handoffs.request({
        phone: contact.phone,
        lid: contact.phone ? null : (address ?? null),
        reason: STALLED_REASON,
        requestId: eventId,
        target: 'TEAM',
      });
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
