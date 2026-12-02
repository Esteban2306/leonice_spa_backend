import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { lastValueFrom, of, throwError } from 'rxjs';
import { AppException } from 'src/common/errors/app.exception';
import {
  MAX_PHONE_FAILURES,
  PhoneAttemptsInterceptor,
} from './phone-attempts.interceptor';

const RESERVATION = '3f1c2c1e-9d52-4a5e-8d6d-0b8f9d3b1111';

function build(stored: string | null = null) {
  const redis = {
    get: jest.fn().mockResolvedValue(stored),
    incr: jest.fn().mockResolvedValue(1),
    ttl: jest.fn().mockResolvedValue(900),
    expire: jest.fn().mockResolvedValue(1),
    del: jest.fn().mockResolvedValue(1),
  };
  const interceptor = new PhoneAttemptsInterceptor(redis as unknown as Redis);
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({ params: { id: RESERVATION } }),
    }),
  } as unknown as ExecutionContext;
  const handler = (result: () => ReturnType<CallHandler['handle']>) =>
    ({ handle: jest.fn(result) }) as CallHandler;
  return { redis, interceptor, context, handler };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('PhoneAttemptsInterceptor', () => {
  it('cuenta un teléfono equivocado y arranca la ventana de 15 minutos', async () => {
    const { redis, interceptor, context, handler } = build();
    const next = handler(() => throwError(() => new ForbiddenException()));
    const stream = await interceptor.intercept(context, next);
    await expect(lastValueFrom(stream)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await flush();
    expect(redis.incr).toHaveBeenCalledWith(
      `reservation-phone-failures:${RESERVATION}`,
    );
    expect(redis.expire).toHaveBeenCalledWith(expect.any(String), 900);
  });

  it('también cuenta RESERVATION_NOT_OWNED de la cancelación', async () => {
    const { redis, interceptor, context, handler } = build();
    const next = handler(() =>
      throwError(() => new AppException('RESERVATION_NOT_OWNED')),
    );
    await expect(
      lastValueFrom(await interceptor.intercept(context, next)),
    ).rejects.toBeInstanceOf(AppException);
    await flush();
    expect(redis.incr).toHaveBeenCalled();
  });

  it('no cuenta errores que no son de propiedad', async () => {
    const { redis, interceptor, context, handler } = build();
    const next = handler(() => throwError(() => new NotFoundException()));
    await expect(
      lastValueFrom(await interceptor.intercept(context, next)),
    ).rejects.toBeInstanceOf(NotFoundException);
    await flush();
    expect(redis.incr).not.toHaveBeenCalled();
  });

  it('bloquea la reserva con RATE_LIMITED sin llegar al handler', async () => {
    const { interceptor, context } = build(String(MAX_PHONE_FAILURES));
    const handle = jest.fn(() => of('ok'));
    const next = { handle } as unknown as CallHandler;
    await expect(interceptor.intercept(context, next)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(handle).not.toHaveBeenCalled();
  });

  it('limpia el contador cuando la verificación sale bien', async () => {
    const { redis, interceptor, context, handler } = build('2');
    const next = handler(() => of('ok'));
    await expect(
      lastValueFrom(await interceptor.intercept(context, next)),
    ).resolves.toBe('ok');
    await flush();
    expect(redis.del).toHaveBeenCalled();
  });

  it('deja pasar si Redis no responde', async () => {
    const { redis, interceptor, context, handler } = build();
    redis.get.mockRejectedValue(new Error('redis down'));
    const next = handler(() => of('ok'));
    await expect(
      lastValueFrom(await interceptor.intercept(context, next)),
    ).resolves.toBe('ok');
  });

  it('repone el vencimiento si la clave quedó sin TTL', async () => {
    const { redis, interceptor, context, handler } = build();
    redis.incr.mockResolvedValue(3);
    redis.ttl.mockResolvedValue(-1);
    const next = handler(() => throwError(() => new ForbiddenException()));
    await expect(
      lastValueFrom(await interceptor.intercept(context, next)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await flush();
    expect(redis.expire).toHaveBeenCalledWith(expect.any(String), 900);
  });

  it('no hace nada si no hay cliente Redis disponible', async () => {
    const { context, handler } = build();
    const sinRedis = new PhoneAttemptsInterceptor();
    const next = handler(() => of('ok'));
    await expect(
      lastValueFrom(await sinRedis.intercept(context, next)),
    ).resolves.toBe('ok');
  });
});
