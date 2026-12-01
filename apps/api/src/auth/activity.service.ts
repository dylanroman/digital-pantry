import { Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service.js";

/**
 * Remembers which days (UTC) each user used the app, and nothing about what
 * they did, for the admin page's retention charts.
 */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);
  /** Users already recorded today by this instance, to write once a day. */
  private day = "";
  private readonly recorded = new Set<string>();

  constructor(private readonly prisma: PrismaService) {}

  /** Never fails the request it's called for. */
  async record(userId: string): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.recorded.clear();
    }
    if (this.recorded.has(userId)) return;
    try {
      await this.prisma.$executeRaw`
        INSERT INTO user_active_day (user_id, active_on)
        VALUES (${userId}::uuid, ${today}::date)
        ON CONFLICT DO NOTHING`;
      if (this.day === today) this.recorded.add(userId);
    } catch (error) {
      this.logger.warn({ err: error }, "Couldn't record a user's activity");
    }
  }
}
