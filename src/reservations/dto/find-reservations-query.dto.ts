import { IsCalendarDate } from '../../common/validation/date-input.validators';
import {
  ArrayMaxSize,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { CancellationSource, ReservationStatus } from '@prisma/client';
import { Transform } from 'class-transformer';

export class FindReservationsQueryDto {
  @IsOptional()
  @IsCalendarDate()
  date?: string;

  @IsOptional()
  @IsCalendarDate()
  from?: string;

  @IsOptional()
  @IsCalendarDate()
  to?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @ArrayMaxSize(10)
  @IsEnum(CancellationSource, { each: true })
  cancellationSources?: CancellationSource[];

  @IsOptional()
  @IsEnum(ReservationStatus)
  status?: ReservationStatus;

  /** Varios estados a la vez, separados por coma (p. ej. el panel de inicio). Si llega también `status`, gana `statuses`. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : value,
  )
  @ArrayMaxSize(10)
  @IsEnum(ReservationStatus, { each: true })
  statuses?: ReservationStatus[];

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true')
  @IsBoolean()
  hasUnresolvedDeposit?: boolean;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
