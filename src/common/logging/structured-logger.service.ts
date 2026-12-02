import { Injectable, LoggerService } from '@nestjs/common';
import { RequestContextService } from '../context/request-context.service';
import { PinoLoggerService } from './pino-logger.service';

@Injectable()
export class StructuredLoggerService implements LoggerService {
  constructor(
    private readonly requestContext: RequestContextService,
    private readonly pinoLogger: PinoLoggerService,
  ) {}

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write('log', message, optionalParams);
  }
  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write('error', message, optionalParams);
  }
  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write('warn', message, optionalParams);
  }
  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write('debug', message, optionalParams);
  }
  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write('verbose', message, optionalParams);
  }
  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write('fatal', message, optionalParams);
  }

  private write(
    level: string,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    const store = this.requestContext.get();
    const text =
      typeof message === 'string' ? message : JSON.stringify(message);

    let context: string | undefined;
    let details: unknown[] | undefined;
    if (optionalParams.length === 1 && typeof optionalParams[0] === 'string') {
      context = optionalParams[0];
    } else if (optionalParams.length > 1) {
      context = optionalParams[optionalParams.length - 1] as string;
      details = optionalParams.slice(0, -1);
    }

    const pinoLevel = this.mapLevel(level);
    const logObj: Record<string, unknown> = {
      msg: text,
      correlationId: store?.correlationId,
      userId: store?.userId,
    };

    if (context) logObj.context = context;
    if (details?.length) logObj.details = details;

    (
      this.pinoLogger as unknown as Record<
        string,
        (obj: Record<string, unknown>) => void
      >
    )[pinoLevel](logObj);
  }

  private mapLevel(level: string): string {
    const levelMap: Record<string, string> = {
      log: 'info',
      error: 'error',
      warn: 'warn',
      debug: 'debug',
      verbose: 'trace',
      fatal: 'fatal',
    };
    return levelMap[level] || 'info';
  }
}
