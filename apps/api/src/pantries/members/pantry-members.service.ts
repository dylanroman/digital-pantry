import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import {
  Paginated,
  PaginationQueryDto,
  toSkipTake,
} from "../../common/dto/pagination.dto.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { PantryAccessService } from "../pantry-access.service.js";
import { PantryMemberDto } from "./dto/member.dto.js";

@Injectable()
export class PantryMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: PantryAccessService,
  ) {}

  /** Any member can see who else is in the pantry. Emails are not exposed. */
  async list(
    userId: string,
    pantryId: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<PantryMemberDto>> {
    const { pantry } = await this.access.requireMember(pantryId, userId);
    const where = { pantryId };
    const [total, members] = await this.prisma.$transaction([
      this.prisma.pantryMember.count({ where }),
      this.prisma.pantryMember.findMany({
        where,
        include: { user: true },
        orderBy: [
          { user: { firstName: "asc" } },
          { user: { lastName: "asc" } },
          { userId: "asc" },
        ],
        ...toSkipTake(query),
      }),
    ]);
    return Paginated.of(
      members.map((member) => ({
        userId: member.userId,
        pantryId: member.pantryId,
        firstName: member.user.firstName,
        lastName: member.user.lastName,
        role: member.userId === pantry.ownerId ? "OWNER" : "MEMBER",
      })),
      total,
      query,
    );
  }

  /**
   * The owner can remove any member; a member can remove themselves (leave).
   * The owner cannot be removed: delete the pantry instead.
   */
  async remove(
    actorId: string,
    pantryId: string,
    targetUserId: string,
  ): Promise<void> {
    const { pantry, role } = await this.access.requireMember(pantryId, actorId);

    if (targetUserId === pantry.ownerId) {
      throw new ConflictException(
        "The pantry owner cannot be removed; delete the pantry instead",
      );
    }
    if (role !== "OWNER" && targetUserId !== actorId) {
      throw new ForbiddenException(
        "Only the pantry owner can remove other members",
      );
    }

    const { count } = await this.prisma.pantryMember.deleteMany({
      where: { pantryId, userId: targetUserId },
    });
    if (count === 0) throw new NotFoundException("Member not found");
  }
}
