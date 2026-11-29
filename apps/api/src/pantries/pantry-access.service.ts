import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { Pantry } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";

export const PANTRY_ROLES = ["OWNER", "MEMBER"] as const;
export type PantryRole = (typeof PANTRY_ROLES)[number];

export interface PantryAccess {
  pantry: Pantry;
  role: PantryRole;
}

/**
 * Single place where pantry authorization is decided. Every pantry service
 * calls this before touching pantry data, so URL tampering cannot bypass it.
 *
 * - Not the owner and not a member -> 404 (existence is not revealed).
 * - Member but the action needs the owner -> 403.
 */
@Injectable()
export class PantryAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireMember(pantryId: string, userId: string): Promise<PantryAccess> {
    const pantry = await this.prisma.pantry.findFirst({
      where: {
        pantryId,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    });
    if (!pantry) throw new NotFoundException("Pantry not found");
    return { pantry, role: pantry.ownerId === userId ? "OWNER" : "MEMBER" };
  }

  async requireOwner(pantryId: string, userId: string): Promise<PantryAccess> {
    const access = await this.requireMember(pantryId, userId);
    if (access.role !== "OWNER") {
      throw new ForbiddenException(
        "Only the pantry owner can perform this action",
      );
    }
    return access;
  }
}
