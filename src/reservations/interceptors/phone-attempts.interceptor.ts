import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import type Redis from 'ioredis';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { AppException } from 'src/common/errors/app.exception';
import { REDIS_CLIENT } from 'src/infrastructure/redis/redis.constants';

export const MAX_PHONE_FAILURES = 5;
export const PHONE_FAILURE_WINDOW_SECONDS = 15 * 60;
const KEY_PREFIX = 'reservation-phone-failures:';

/**
 * Las rutas públicas de una reserva se autorizan con el id (UUID) y el
 * teléfono de la clienta. El límite por IP no frena a quien rota IPs, así que
 * se cuentan además los teléfonos erróneos por reserva y, pasado el máximo, se
 * bloquea esa reserva un rato. Si Redis no responde se deja pasar: el límite
 * por IP del throttler sigue activo.
 */
@Injectable()
export class PhoneAttemptsInterceptor implements NestInterceptor {
  private readonly logger = new Logger(PhoneAttemptsInterceptor.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<Request>();
    const reservationId = request.params.id;
    if (typeof reservationId !== 'string') return next.handle();

    const key = `${KEY_PREFIX}${reservationId}`;
    if ((await this.failures(key)) >= MAX_PHONE_FAILURES) {
      throw new AppException('RATE_LIMITED');
    }

    return next.handle().pipe(
      tap(() => void this.clear(key)),
      catchError((error: unknown) => {
        if (isOwnershipFailure(error)) void this.record(key);
        return throwError(() => error);
      }),
    );
  }

  private async failures(key: string): Promise<number> {
    try {
      return Number((await this.redis.get(key)) ?? 0);
    } catch (error) {
      this.warn(error);
      return 0;
    }
  }

  private async record(key: string): Promise<void> {
    try {
      const count = await this.redis.incr(key);
      // Si una vez falló el expire, la clave quedaría sin vencimiento y la
      // reserva bloqueada para siempre: se repone cuando falta el TTL.
      if (count === 1 || (await this.redis.ttl(key)) === -1) {
        await this.redis.expire(key, PHONE_FAILURE_WINDOW_SECONDS);
      }
    } catch (error) {
      this.warn(error);
    }
  }

  private async clear(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (error) {
      this.warn(error);
    }
  }

  private warn(error: unknown): void {
    this.logger.warn(
      `Límite de intentos no disponible: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

function isOwnershipFailure(error: unknown): boolean {
  return (
    error instanceof ForbiddenException ||
    (error instanceof AppException && error.code === 'RESERVATION_NOT_OWNED')
  );
}
