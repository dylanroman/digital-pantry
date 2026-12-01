import { Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service.js";

/**
 * Login sessions. Every access token names its session (`sid`), and the guard
 * checks it on each request, so deleting the row ends the login at once.
 */
@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, lifetimeSeconds: number): Promise<string> {
    const now = Date.now();
    // Each login tidies up the user's expired sessions.
    await this.prisma.userSession.deleteMany({
      where: { userId, expiresAt: { lte: new Date(now) } },
    });
    const { sessionId } = await this.prisma.userSession.create({
      data: { userId, expiresAt: new Date(now + lifetimeSeconds * 1000) },
      select: { sessionId: true },
    });
    return sessionId;
  }

  /** Whether it's the user's session and hasn't ended. */
  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.prisma.userSession.findUnique({
      where: { sessionId, userId, expiresAt: { gt: new Date() } },
      select: { sessionId: true },
    });
    return session !== null;
  }

  async end(sessionId: string): Promise<void> {
    await this.prisma.userSession.deleteMany({ where: { sessionId } });
  }

  async endAll(userId: string): Promise<void> {
    await this.prisma.userSession.deleteMany({ where: { userId } });
  }
}
