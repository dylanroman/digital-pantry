import { Injectable } from "@nestjs/common";

import { Paginated, toSkipTake } from "../common/dto/pagination.dto.js";
import { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import {
  CreatePantryDto,
  ListPantriesQueryDto,
  PANTRY_COUNTS,
  PantryDto,
  toPantryDto,
  UpdatePantryDto,
} from "./dto/pantry.dto.js";
import { PantryAccessService } from "./pantry-access.service.js";

@Injectable()
export class PantriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
  ) {}

  /** Creates the pantry and the owner's PantryMember row in one transaction. */
  async create(userId: string, dto: CreatePantryDto): Promise<PantryDto> {
    const pantry = await this.prisma.$transaction(async (tx) => {
      const created = await tx.pantry.create({
        data: { pantryName: dto.pantryName, ownerId: userId },
      });
      await tx.pantryMember.create({
        data: { pantryId: created.pantryId, userId },
      });
      return tx.pantry.findUniqueOrThrow({
        where: { pantryId: created.pantryId },
        include: PANTRY_COUNTS,
      });
    });
    return toPantryDto(pantry, userId);
  }

  /** Pantries the caller owns or is a member of. */
  async list(
    userId: string,
    query: ListPantriesQueryDto,
  ): Promise<Paginated<PantryDto>> {
    const accessible: Prisma.PantryWhereInput =
      query.role === "OWNER"
        ? { ownerId: userId }
        : query.role === "MEMBER"
          ? { ownerId: { not: userId }, members: { some: { userId } } }
          : { OR: [{ ownerId: userId }, { members: { some: { userId } } }] };

    const where: Prisma.PantryWhereInput = {
      AND: [
        accessible,
        query.search
          ? { pantryName: { contains: query.search, mode: "insensitive" } }
          : {},
      ],
    };

    const [total, pantries] = await this.prisma.$transaction([
      this.prisma.pantry.count({ where }),
      this.prisma.pantry.findMany({
        where,
        include: PANTRY_COUNTS,
        orderBy: [{ pantryName: query.sortOrder }, { pantryId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(
      pantries.map((pantry) => toPantryDto(pantry, userId)),
      total,
      query,
    );
  }

  async get(userId: string, pantryId: string): Promise<PantryDto> {
    await this.access.requireMember(pantryId, userId);
    const pantry = await this.prisma.pantry.findUniqueOrThrow({
      where: { pantryId },
      include: PANTRY_COUNTS,
    });
    return toPantryDto(pantry, userId);
  }

  async update(
    userId: string,
    pantryId: string,
    dto: UpdatePantryDto,
  ): Promise<PantryDto> {
    await this.access.requireOwner(pantryId, userId);
    const pantry = await this.prisma.pantry.update({
      where: { pantryId },
      data: { pantryName: dto.pantryName },
      include: PANTRY_COUNTS,
    });
    return toPantryDto(pantry, userId);
  }

  /** Deleting a pantry cascades to its members, invites, and pantry foods. */
  async remove(userId: string, pantryId: string): Promise<void> {
    await this.access.requireOwner(pantryId, userId);
    await this.prisma.pantry.delete({ where: { pantryId } });
  }
}
