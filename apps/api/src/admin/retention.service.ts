import { Injectable } from "@nestjs/common";

import { PrismaService } from "../prisma/prisma.service.js";
import type {
  RetentionDto,
  RetentionPeriod,
  RetentionPointDto,
} from "./dto/admin.dto.js";

/** Days in a period, periods followed after joining, and periods charted. */
const SHAPE = {
  day: { days: 1, follow: 14, recent: 14 },
  week: { days: 7, follow: 8, recent: 12 },
} as const;

interface CohortRow {
  start: string;
  period: number;
  size: number;
  eligible: number;
  retained: number;
}

/**
 * How many users keep using the app. A user's period N is the Nth day or week
 * counted from the day they joined. It counts only once it's over, and only
 * if use was already being recorded, so nobody looks lost who isn't. All
 * dates are UTC; deleted users aren't included.
 */
@Injectable()
export class RetentionService {
  constructor(private readonly prisma: PrismaService) {}

  async get(period: RetentionPeriod): Promise<RetentionDto> {
    const { days, follow, recent } = SHAPE[period];
    const [tracked, rows, active] = await Promise.all([
      this.prisma.$queryRaw<{ since: string | null }[]>`
        SELECT MIN(active_on)::text AS since FROM user_active_day`,
      this.cohortRows(period, days, follow),
      this.prisma.$queryRaw<
        { start: string; newUsers: number; returningUsers: number }[]
      >`
        WITH buckets AS (
          SELECT (date_trunc(${period}, now() AT TIME ZONE 'UTC')::date
                  - i * ${days}::int) AS start
          FROM generate_series(0, ${recent}::int - 1) AS i
        ), activity AS (
          SELECT date_trunc(${period}, a.active_on::timestamp)::date AS start,
                 a.user_id,
                 date_trunc(${period}, u.created_at AT TIME ZONE 'UTC')::date
                   AS joined
          FROM user_active_day a JOIN "user" u USING (user_id)
          GROUP BY 1, 2, 3
        )
        SELECT b.start::text AS start,
          COUNT(a.user_id) FILTER (WHERE a.joined >= b.start)::int
            AS "newUsers",
          COUNT(a.user_id) FILTER (WHERE a.joined < b.start)::int
            AS "returningUsers"
        FROM buckets b LEFT JOIN activity a ON a.start = b.start
        WHERE b.start + ${days}::int
              > (SELECT MIN(active_on) FROM user_active_day)
        GROUP BY b.start ORDER BY b.start`,
    ]);

    const curve: RetentionPointDto[] = [];
    for (let n = 1; n <= follow; n++) {
      const of = rows.filter((row) => row.period === n);
      curve.push({
        period: n,
        eligible: sum(of.map((row) => row.eligible)),
        retained: sum(of.map((row) => row.retained)),
      });
    }
    const starts = [...new Set(rows.map((row) => row.start))].slice(-recent);
    return {
      period,
      trackedSince: tracked[0]?.since ?? null,
      active,
      curve,
      cohorts: starts.reverse().map((start) => {
        const of = rows.filter((row) => row.start === start);
        return {
          start,
          size: of[0]?.size ?? 0,
          // Only once the whole cohort has finished the period.
          retained: of.map((row) =>
            row.eligible === row.size ? row.retained : null,
          ),
        };
      }),
    };
  }

  /** Users by the day or week they joined, and how many were back in each. */
  private cohortRows(period: RetentionPeriod, days: number, follow: number) {
    return this.prisma.$queryRaw<CohortRow[]>`
      WITH tracking AS (
        SELECT MIN(active_on) AS since FROM user_active_day
      ), people AS (
        SELECT user_id, (created_at AT TIME ZONE 'UTC')::date AS joined
        FROM "user"
      ), periods AS (
        SELECT p.user_id, p.joined, n, p.joined + n * ${days}::int AS first_day
        FROM people p CROSS JOIN generate_series(1, ${follow}::int) AS n
      ), results AS (
        SELECT joined, n,
          COALESCE(
            first_day > (SELECT since FROM tracking)
              AND first_day + ${days}::int <= (now() AT TIME ZONE 'UTC')::date,
            false) AS eligible,
          EXISTS (
            SELECT 1 FROM user_active_day a
            WHERE a.user_id = periods.user_id
              AND a.active_on >= first_day
              AND a.active_on < first_day + ${days}::int) AS retained
        FROM periods
      )
      SELECT date_trunc(${period}, joined::timestamp)::date::text AS start,
        n::int AS period,
        COUNT(*)::int AS size,
        COUNT(*) FILTER (WHERE eligible)::int AS eligible,
        COUNT(*) FILTER (WHERE eligible AND retained)::int AS retained
      FROM results
      GROUP BY 1, 2 ORDER BY 1, 2`;
  }
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
