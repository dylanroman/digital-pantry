import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { SessionsService } from "../auth/sessions.service.js";
import { Paginated, toSkipTake } from "../common/dto/pagination.dto.js";
import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import type {
  AdminStatsDto,
  AdminUserDto,
  ListUsersQueryDto,
} from "./dto/admin.dto.js";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** What admins can see and do. It doesn't include what's in people's pantries. */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  async stats(adminId: string): Promise<AdminStatsDto> {
    const now = Date.now();
    const active = { some: { expiresAt: { gt: new Date(now) } } };
    const [admin, users, newUsers, loggedInUsers, pantries, customFoods] =
      await Promise.all([
        this.prisma.admin.findUniqueOrThrow({ where: { adminId } }),
        this.prisma.user.count(),
        this.prisma.user.count({
          where: { createdAt: { gte: new Date(now - WEEK_MS) } },
        }),
        this.prisma.user.count({ where: { sessions: active } }),
        this.prisma.pantry.count(),
        this.prisma.userFood.count(),
      ]);
    return {
      email: admin.email,
      users,
      newUsers,
      loggedInUsers,
      pantries,
      customFoods,
    };
  }

  /** Newest first. Each word must be in the name or email. */
  async listUsers(query: ListUsersQueryDto): Promise<Paginated<AdminUserDto>> {
    const words = (query.search ?? "").split(/\s+/).filter(Boolean);
    const where: Prisma.UserWhereInput = {
      AND: words.map((word) => {
        const contains = { contains: word, mode: "insensitive" as const };
        return {
          OR: [
            { firstName: contains },
            { lastName: contains },
            { auth: { email: contains } },
          ],
        };
      }),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: {
          auth: {
            select: { email: true, password: { select: { userId: true } } },
          },
          oauthAccounts: { select: { provider: true } },
          _count: {
            select: {
              ownedPantries: true,
              sessions: { where: { expiresAt: { gt: new Date() } } },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { userId: "asc" }],
        ...toSkipTake(query),
      }),
    ]);
    const items = rows.map((row): AdminUserDto => ({
      userId: row.userId,
      email: row.auth?.email ?? "",
      firstName: row.firstName,
      lastName: row.lastName,
      createdAt: row.createdAt.toISOString(),
      password: Boolean(row.auth?.password),
      google: row.oauthAccounts.length > 0,
      ownedPantries: row._count.ownedPantries,
      activeSessions: row._count.sessions,
    }));
    return Paginated.of(items, total, query);
  }

  /** Ends the user's logins on every device. */
  async logoutUser(adminId: string, userId: string): Promise<void> {
    await this.requireUser(userId);
    await this.sessions.endAll(userId);
    this.logger.warn({ adminId, userId }, "Admin logged out a user");
  }

  /** Deletes the account, the pantries it owns and its custom foods. */
  async deleteUser(adminId: string, userId: string): Promise<void> {
    await this.requireUser(userId);
    const shared = await this.prisma.pantryFood.count({
      where: {
        food: { userFood: { createdBy: userId } },
        pantry: { ownerId: { not: userId } },
      },
    });
    if (shared > 0) {
      throw new ConflictException({
        code: "USER_FOODS_IN_USE",
        message:
          "Foods this user created are in other people's pantries. They have to be removed from those pantries first.",
      });
    }
    const { count } = await this.prisma.user.deleteMany({ where: { userId } });
    if (count === 0) throw new NotFoundException("User not found");
    this.logger.warn({ adminId, userId }, "Admin deleted a user");
  }

  private async requireUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!user) throw new NotFoundException("User not found");
  }
}
