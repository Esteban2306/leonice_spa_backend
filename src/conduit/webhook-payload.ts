import { BadRequestException, ValidationPipe } from '@nestjs/common';

/**
 * Lector tolerante de los webhooks de Conduit: los campos que aún no
 * conocemos se descartan en vez de responder 400. Conduit no reintenta un
 * 400, así que rechazar un campo nuevo perdería el evento.
 *
 * Los controladores reciben el cuerpo como `unknown` para que el pipe global
 * (que sí rechaza campos extra) no lo toque, y lo validan aquí.
 */
const tolerant = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: false,
  transform: true,
});

/** Tipos de estado de mensaje que entendemos. Uno nuevo `message.*` no es un estado. */
export const MESSAGE_STATUS_EVENTS: ReadonlySet<string> = new Set([
  'message.sent',
  'message.failed',
  'message.dead',
  'message.cancelled',
]);

export const VERIFICATION_EVENTS: ReadonlySet<string> = new Set([
  'verification.valid',
  'verification.invalid',
  'verification.needs_review',
  'verification.unreadable',
  'verification.not_applicable',
  'verification.error',
  'verification.reviewed',
]);

export function eventOf(body: unknown): string {
  const event =
    typeof body === 'object' && body !== null
      ? (body as { event?: unknown }).event
      : undefined;
  if (typeof event !== 'string' || event.trim() === '') {
    throw new BadRequestException('event must be a string');
  }
  return event;
}

/** Id del evento (formato nuevo, firmado) o, si no viene, el id de entrega del header. */
export function eventIdOf(body: unknown, header?: string): string | undefined {
  const id =
    typeof body === 'object' && body !== null
      ? (body as { id?: unknown }).id
      : undefined;
  return typeof id === 'string' && id !== '' && id.length <= 100 ? id : header;
}

export function validated<T>(metatype: new () => T, body: unknown): Promise<T> {
  return tolerant.transform(body, { type: 'body', metatype }) as Promise<T>;
}
