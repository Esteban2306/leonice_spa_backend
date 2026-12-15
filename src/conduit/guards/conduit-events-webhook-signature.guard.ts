import {
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConduitWebhookSignatureGuard } from './conduit-webhook-signature.guard';

/**
 * Firma de los eventos de conversación y conexión (formato 2). Conduit le
 * genera su propio secreto: va en CONDUIT_EVENTS_WEBHOOK_SECRET. Sin él la
 * ruta responde 503: Conduit reintenta, en vez de descartar como con un 401.
 */
@Injectable()
export class ConduitEventsWebhookSignatureGuard extends ConduitWebhookSignatureGuard {
  protected override readonly secretKey = 'CONDUIT_EVENTS_WEBHOOK_SECRET';

  override canActivate(context: ExecutionContext): boolean {
    if (!this.config.get<string>(this.secretKey)) {
      throw new ServiceUnavailableException(
        `Falta configurar ${this.secretKey}`,
      );
    }
    return super.canActivate(context);
  }
}
