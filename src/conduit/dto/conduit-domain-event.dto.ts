import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ConduitDomainEventDataDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  conversationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  connectionId?: string;

  /** Teléfono o LID; no llega si el endpoint no recibe datos de contacto. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contact?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  previousStatus?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  attempts?: number;
}

/** Envoltorio de formato 2 de Conduit. */
export class ConduitDomainEventDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  event!: string;

  @IsObject()
  @ValidateNested()
  @Type(() => ConduitDomainEventDataDto)
  data!: ConduitDomainEventDataDto;
}
