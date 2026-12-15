import { Injectable } from '@nestjs/common';
import { ConduitWebhookSignatureGuard } from './conduit-webhook-signature.guard';

/**
 * Firma de los eventos de conversación y conexión (formato 2). Conduit le
 * genera su propio secreto: va en CONDUIT_EVENTS_WEBHOOK_SECRET. Sin él la
 * ruta rechaza todo.
 */
@Injectable()
export class ConduitEventsWebhookSignatureGuard extends ConduitWebhookSignatureGuard {
  protected override readonly secretKey = 'CONDUIT_EVENTS_WEBHOOK_SECRET';
}
