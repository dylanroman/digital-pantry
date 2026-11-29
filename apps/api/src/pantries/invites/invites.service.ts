import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { Paginated, toSkipTake } from "../../common/dto/pagination.dto.js";
import { InviteStatus, Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { toUserSummaryDto } from "../../users/dto/user-profile.dto.js";
import { PantryAccessService } from "../pantry-access.service.js";
import {
  CreateInviteDto,
  ListInvitesQueryDto,
  PantryInviteDto,
  RespondToInviteDto,
} from "./dto/invite.dto.js";

const INVITE_INCLUDE = {
  pantry: { select: { pantryName: true } },
  invitee: true,
  inviter: true,
} as const;

type InviteRow = Prisma.PantryInviteGetPayload<{
  include: typeof INVITE_INCLUDE;
}>;

function toInviteDto(invite: InviteRow): PantryInviteDto {
  return {
    pantryId: invite.pantryId,
    pantryName: invite.pantry.pantryName,
    userId: invite.userId,
    status: invite.status,
    invitee: toUserSummaryDto(invite.invitee),
    invitedBy: toUserSummaryDto(invite.inviter),
  };
}

/**
 * PantryInvite has a composite primary key (user_id, pantry_id), so a user has
 * at most one invite row per pantry. Re-inviting after a decline/revoke/leave
 * reuses that row and sets it back to PENDING.
 */
@Injectable()
export class InvitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
  ) {}

  async create(
    actorId: string,
    pantryId: string,
    dto: CreateInviteDto,
  ): Promise<PantryInviteDto> {
    await this.access.requireOwner(pantryId, actorId);

    const invitee = await this.prisma.userAuth.findUnique({
      where: { email: dto.email },
      select: { userId: true },
    });
    if (!invitee)
      throw new NotFoundException("No user with that email was found");

    const userId = invitee.userId;

    const invite = await this.prisma.$transaction(async (tx) => {
      const member = await tx.pantryMember.findUnique({
        where: { userId_pantryId: { userId, pantryId } },
      });
      if (member) {
        throw new ConflictException("User is already a member of this pantry");
      }

      const existing = await tx.pantryInvite.findUnique({
        where: { userId_pantryId: { userId, pantryId } },
      });
      if (existing?.status === InviteStatus.PENDING) {
        throw new ConflictException(
          "User already has a pending invite to this pantry",
        );
      }

      return tx.pantryInvite.upsert({
        where: { userId_pantryId: { userId, pantryId } },
        create: {
          userId,
          pantryId,
          invitedBy: actorId,
          status: InviteStatus.PENDING,
        },
        update: { invitedBy: actorId, status: InviteStatus.PENDING },
        include: INVITE_INCLUDE,
      });
    });

    return toInviteDto(invite);
  }

  /** Invites sent for a pantry (owner only). */
  async listForPantry(
    actorId: string,
    pantryId: string,
    query: ListInvitesQueryDto,
  ): Promise<Paginated<PantryInviteDto>> {
    await this.access.requireOwner(pantryId, actorId);
    return this.paginate({ pantryId, status: query.status }, query);
  }

  /** Invites received by the caller. */
  async listForUser(
    userId: string,
    query: ListInvitesQueryDto,
  ): Promise<Paginated<PantryInviteDto>> {
    return this.paginate({ userId, status: query.status }, query);
  }

  /**
   * Accept or decline. Only the invited user can respond; anyone else gets 404.
   * Accepting adds the PantryMember row in the same transaction.
   */
  async respond(
    actorId: string,
    pantryId: string,
    userId: string,
    dto: RespondToInviteDto,
  ): Promise<PantryInviteDto> {
    if (actorId !== userId) throw new NotFoundException("Invite not found");

    const invite = await this.prisma.$transaction(async (tx) => {
      const key = { userId_pantryId: { userId, pantryId } };
      const current = await tx.pantryInvite.findUnique({ where: key });
      if (!current) throw new NotFoundException("Invite not found");

      // Conditional update guards against two concurrent responses.
      const { count } = await tx.pantryInvite.updateMany({
        where: { userId, pantryId, status: InviteStatus.PENDING },
        data: { status: dto.status },
      });
      if (count === 0) {
        throw new ConflictException(
          `Invite is ${current.status.toLowerCase()} and can no longer be answered`,
        );
      }

      if (dto.status === InviteStatus.ACCEPTED) {
        await tx.pantryMember.createMany({
          data: [{ userId, pantryId }],
          skipDuplicates: true,
        });
      }

      return tx.pantryInvite.findUniqueOrThrow({
        where: key,
        include: INVITE_INCLUDE,
      });
    });

    return toInviteDto(invite);
  }

  /** Owner revokes a pending invite. The row is kept with status REVOKED. */
  async revoke(
    actorId: string,
    pantryId: string,
    userId: string,
  ): Promise<void> {
    await this.access.requireOwner(pantryId, actorId);

    const { count } = await this.prisma.pantryInvite.updateMany({
      where: { userId, pantryId, status: InviteStatus.PENDING },
      data: { status: InviteStatus.REVOKED },
    });
    if (count > 0) return;

    const existing = await this.prisma.pantryInvite.findUnique({
      where: { userId_pantryId: { userId, pantryId } },
    });
    if (!existing) throw new NotFoundException("Invite not found");
    throw new ConflictException(
      `Invite is ${existing.status.toLowerCase()}; only pending invites can be revoked`,
    );
  }

  private async paginate(
    where: Prisma.PantryInviteWhereInput,
    query: ListInvitesQueryDto,
  ): Promise<Paginated<PantryInviteDto>> {
    const [total, invites] = await this.prisma.$transaction([
      this.prisma.pantryInvite.count({ where }),
      this.prisma.pantryInvite.findMany({
        where,
        include: INVITE_INCLUDE,
        orderBy: [
          { pantry: { pantryName: "asc" } },
          { pantryId: "asc" },
          { userId: "asc" },
        ],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(invites.map(toInviteDto), total, query);
  }
}
