import { Injectable } from '@nestjs/common';
import { ClientTagKey, Prisma } from '@prisma/client';
import { ClientsRepository } from './repositories/clients.repository';
import { ClientTagsService } from './tags/client-tags.service';
import { ResolveClientDto } from './dto/resolve-client.dto';
import { normalizePhone } from './utils/normalize-phone.util';
import { UpdateClientDto } from './dto/update-client.dto';
import { clientsHistoryRepository } from './repositories/client-history.repository';
import { ConsentService } from './consent/consent.service';
import { SetHairProfileDto } from './dto/set-hair-profile.dto';
import {
  getHairProfileStatus,
  hairProfileExpiryCutoff,
  toHairProfileView,
} from './domain/hair-profile.util';
import { CreateClientDto } from './dto/create-client.dto';
import { RecordConsentDto } from './dto/record-consent.dto';
import { AppException } from '../common/errors/app.exception';
import { calendarDateToUtcMidnight } from '../common/validation/date-input.validators';
import { getDayBoundaries } from '../reservations/domain/day-boundaries';
import {
  ClientDetailView,
  ClientView,
  computeReservationStats,
  toClientReservationSummary,
  toClientView,
} from './domain/client-view';

function isUniquePhoneViolation(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target)
    ? target.includes('phone')
    : typeof target === 'string' && target.includes('phone');
}

const MIN_NAME_QUERY = 2;
const MIN_PHONE_DIGITS = 4;

export interface ResolveClientOptions {
  trustedIdentity: boolean;
}

@Injectable()
export class ClientsService {
  constructor(
    private readonly repository: ClientsRepository,
    private readonly historyRepository: clientsHistoryRepository,
    private readonly consentService: ConsentService,
    private readonly tagsService: ClientTagsService,
  ) {}

  resolveDependent(
    clientId: string,
    dependent: { name: string; birthDate: string },
  ) {
    const name = dependent.name.trim().replace(/\s+/g, ' ');
    return this.repository.findOrCreateDependent(clientId, {
      name,
      nameKey: name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase(),
      birthDate: calendarDateToUtcMidnight(dependent.birthDate),
    });
  }

  async resolveOrCreateForBooking(
    dto: ResolveClientDto,
    options: ResolveClientOptions = { trustedIdentity: false },
  ) {
    const normalizedPhone = normalizePhone(dto.phone);
    const whatsappJid = options.trustedIdentity ? dto.whatsappJid : undefined;

    let client = whatsappJid
      ? await this.repository.findByWhatsappJid(whatsappJid)
      : null;

    if (!client) {
      client = await this.repository.findByPhone(normalizedPhone);
    }

    const hasSensitiveInput =
      dto.allergies !== undefined || dto.isPregnant !== undefined;

    if (!client) {
      if (!dto.name) {
        throw new AppException('CLIENT_REQUIRED_FIELDS', {
          details: { missing: ['name'] },
        });
      }

      if (hasSensitiveInput) {
        this.consentService.assertValidConsent(dto.consent);
      }

      let created: Awaited<ReturnType<ClientsRepository['create']>>;
      try {
        created = await this.repository.create({
          phone: normalizedPhone,
          name: dto.name,
          birthDate: dto.birthDate
            ? calendarDateToUtcMidnight(dto.birthDate)
            : null,
          whatsappJid,
          allergies: dto.allergies,
          isPregnant: dto.isPregnant || false,
        });
      } catch (error) {
        // Dos solicitudes simultáneas de una clienta nueva pasan ambas el
        // findByPhone: la que pierde la carrera reutiliza la ficha ya creada.
        const concurrent = isUniquePhoneViolation(error)
          ? await this.repository.findByPhone(normalizedPhone)
          : null;
        if (!concurrent) throw error;
        return concurrent;
      }

      if (hasSensitiveInput) {
        await this.consentService.recordHealthDataConsent(
          created.id,
          dto.consent!.policyVersion,
        );
      }
      return created;
    }

    if (!options.trustedIdentity) {
      return client;
    }

    if (hasSensitiveInput) {
      await this.consentService.ensureHealthDataConsent(client.id, dto.consent);
    }

    return this.repository.fillMissingFields(client, {
      birthDate: dto.birthDate
        ? calendarDateToUtcMidnight(dto.birthDate)
        : undefined,
      whatsappJid,
      allergies: dto.allergies,
      isPregnant: dto.isPregnant,
    });
  }

  async search(query?: string, page = 1, pageSize = 20, tags?: ClientTagKey[]) {
    const term = query?.trim() ?? '';
    const phoneDigits = term.replace(/\D/g, '');
    const searchesPhone = phoneDigits.length >= MIN_PHONE_DIGITS;
    const searchesName =
      term.length >= MIN_NAME_QUERY && !/^[\d\s+()-]+$/.test(term);
    if (term.length > 0 && !searchesPhone && !searchesName) {
      throw new AppException('CLIENT_SEARCH_TOO_SHORT');
    }

    const result = await this.repository.search(
      {
        name: searchesName ? term : undefined,
        phoneDigits: searchesPhone ? phoneDigits : undefined,
        tags,
      },
      page,
      pageSize,
    );

    const now = new Date();
    const tagsByClient = await this.tagsService.tagsFor(
      result.data.map((client) => client.id),
    );
    return {
      data: result.data.map((client) => ({
        id: client.id,
        name: client.name,
        phone: client.phone,
        createdAt: client.createdAt,
        reservationCount: client._count.reservations,
        missingBirthDate: client.birthDate === null,
        lastReservation: client.reservations[0] ?? null,
        hairProfileStatus: getHairProfileStatus(client, now),
        tags: (tagsByClient.get(client.id) ?? []).map(({ key, detail }) => ({
          key,
          detail,
        })),
      })),
      pagination: result.pagination,
    };
  }

  async createByAdmin(dto: CreateClientDto): Promise<ClientView> {
    const phone = normalizePhone(dto.phone);
    const existing = await this.repository.findByPhone(phone);
    if (existing) {
      throw new AppException('CLIENT_ALREADY_EXISTS', {
        details: { clientId: existing.id },
      });
    }

    const hasSensitiveInput =
      dto.allergies !== undefined || dto.isPregnant !== undefined;
    if (hasSensitiveInput && !dto.healthDataPolicyVersion) {
      throw new AppException('CLIENT_HEALTH_CONSENT_REQUIRED');
    }

    const created = await this.repository.create({
      phone,
      name: dto.name,
      birthDate: dto.birthDate
        ? calendarDateToUtcMidnight(dto.birthDate)
        : null,
      allergies: dto.allergies,
      isPregnant: dto.isPregnant ?? false,
    });

    if (hasSensitiveInput && dto.healthDataPolicyVersion) {
      await this.consentService.recordHealthDataConsent(
        created.id,
        dto.healthDataPolicyVersion,
      );
    }
    return toClientView(created);
  }

  async recordConsent(id: string, dto: RecordConsentDto) {
    await this.requireClient(id);
    await this.consentService.ensureConsent(id, dto.type, {
      accepted: true,
      policyVersion: dto.policyVersion,
    });
    return this.getDetail(id);
  }

  async getDetail(id: string): Promise<ClientDetailView> {
    const client = await this.requireClient(id);
    const now = new Date();
    const [history, tags] = await Promise.all([
      this.historyRepository.getReservationHistory(id, now),
      this.tagsService.refreshClient(id, now),
    ]);
    return {
      ...toClientView(client, now),
      stats: computeReservationStats(history.statusCounts, history.upcoming),
      reservations: history.reservations.map(toClientReservationSummary),
      consents: history.consentRecords,
      tags,
    };
  }

  async setHairProfile(id: string, dto: SetHairProfileDto) {
    await this.requireClient(id);
    const updated = await this.repository.setHairProfile(
      id,
      {
        hairLength: dto.hairLength,
        hairColor: dto.hairColor,
        hairDensity: dto.hairDensity,
      },
      new Date(),
    );
    return toHairProfileView(updated);
  }

  async confirmHairProfile(id: string) {
    await this.requireClient(id);
    const renewed = await this.repository.renewHairProfileIfComplete(
      id,
      new Date(),
    );
    if (!renewed) {
      throw new AppException('HAIR_PROFILE_MISSING', {
        details: { clientId: id },
      });
    }
    const client = await this.requireClient(id);
    return toHairProfileView(client);
  }

  async findPendingHairProfiles(page: number, pageSize: number) {
    const now = new Date();
    const { clients, total } = await this.repository.findPendingHairProfiles({
      upcomingFrom: getDayBoundaries(now).dayStart,
      expiredBefore: hairProfileExpiryCutoff(now),
      page,
      pageSize,
    });

    return {
      data: clients.map((client) => ({
        clientId: client.id,
        name: client.name,
        phone: client.phone,
        hairProfile: toHairProfileView(client, now),
        nextReservation: client.reservations[0]
          ? {
              reservationId: client.reservations[0].id,
              scheduledStart: client.reservations[0].scheduledStart,
              status: client.reservations[0].status,
              treatment: client.reservations[0].treatment.name,
            }
          : null,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  private async requireClient(id: string) {
    const client = await this.repository.findById(id);
    if (!client) {
      throw new AppException('CLIENT_NOT_FOUND', { details: { clientId: id } });
    }
    return client;
  }

  async setDepositExempt(
    id: string,
    depositExempt: boolean,
  ): Promise<ClientView> {
    await this.requireClient(id);
    return toClientView(await this.repository.update(id, { depositExempt }));
  }

  async update(id: string, dto: UpdateClientDto): Promise<ClientView> {
    await this.requireClient(id);

    if (dto.allergies !== undefined || dto.isPregnant !== undefined) {
      const alreadyConsented =
        await this.consentService.hasHealthDataConsent(id);
      if (!alreadyConsented) {
        throw new AppException('CLIENT_HEALTH_CONSENT_REQUIRED', {
          details: { clientId: id },
        });
      }
    }

    const updated = await this.repository.update(id, {
      name: dto.name,
      birthDate: dto.birthDate
        ? calendarDateToUtcMidnight(dto.birthDate)
        : undefined,
      allergies: dto.allergies,
      isPregnant: dto.isPregnant,
    });
    return toClientView(updated);
  }
}
