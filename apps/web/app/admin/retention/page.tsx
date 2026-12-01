import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import { cn } from "@repo/ui/lib/utils";
import { ChartLine } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminHeader } from "@/components/admin/admin-header";
import {
  ActiveUsersChart,
  RetentionChart,
  type RetentionPoint,
} from "@/components/admin/charts";
import { EmptyState } from "@/components/empty-state";
import { adminApi } from "@/lib/admin/api";
import { countTicks, percent, shortDate } from "@/lib/admin/chart";
import type { AdminRetention, AdminStats } from "@/lib/api/types";

export const metadata: Metadata = { title: "Retention" };

/** Joining itself: everyone, by definition. */
const start = (users: number): RetentionPoint => ({
  key: "0",
  label: "Joined",
  title: "Joined",
  value: users > 0 ? 100 : null,
  retained: users,
  eligible: users,
});

const words = (data: AdminRetention) =>
  data.period === "day"
    ? { noun: "day", Noun: "Day", Adverb: "Daily" }
    : { noun: "week", Noun: "Week", Adverb: "Weekly" };

export default async function RetentionPage() {
  const fetchPeriod = (period: AdminRetention["period"]) =>
    adminApi<AdminRetention>("/admin/retention", { query: { period } });
  const [{ data: stats }, { data: week }, { data: day }] = await Promise.all([
    adminApi<AdminStats>("/admin/stats"),
    fetchPeriod("week"),
    fetchPeriod("day"),
  ]);
  const { trackedSince } = week;

  return (
    <>
      <AdminHeader email={stats.email} current="/admin/retention" />
      {trackedSince === null ? (
        <EmptyState
          icon={<ChartLine aria-hidden="true" />}
          title="Nothing recorded yet"
          description="The charts start once someone uses the app."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {[week, day].map((data) => (
            <CurveCard
              key={data.period}
              data={data}
              users={stats.users}
              trackedSince={trackedSince}
            />
          ))}
          {[week, day].map((data) => (
            <ActiveCard key={data.period} data={data} />
          ))}
          {[week, day].map((data) => (
            <CohortCard key={data.period} data={data} />
          ))}
          <p className="text-sm text-muted-foreground lg:col-span-2">
            Recorded since {shortDate(trackedSince)}: the days each person used
            the app, not what they did. Dates are UTC, weeks start on Monday,
            and deleted users aren&apos;t counted.
          </p>
        </div>
      )}
    </>
  );
}

/** Share of users back in each period after joining. */
function CurveCard({
  data,
  users,
  trackedSince,
}: {
  data: AdminRetention;
  users: number;
  trackedSince: string;
}) {
  const { noun, Noun, Adverb } = words(data);
  const points = [
    start(users),
    ...data.curve.map((p): RetentionPoint => ({
      key: String(p.period),
      label: `${Noun} ${p.period}`,
      title: `${Noun} ${p.period} after joining`,
      value: percent(p.retained, p.eligible),
      retained: p.retained,
      eligible: p.eligible,
    })),
  ];
  const hasResults = data.curve.some((p) => p.eligible > 0);
  return (
    <ChartCard
      title={`${Adverb} retention`}
      description={`Of the users who finished each ${noun} after joining, the share who used the app in it.`}
    >
      {hasResults ? (
        <RetentionChart
          label={`Share of users back in each ${noun} after joining`}
          points={points}
        />
      ) : (
        <p className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
          No results yet. Use has been recorded since {shortDate(trackedSince)},
          and a {noun} counts once it&apos;s over, so the first results take
          about {data.period === "day" ? "two days" : "one to two weeks"}.
        </p>
      )}
    </ChartCard>
  );
}

/** New and returning users in each period. */
function ActiveCard({ data }: { data: AdminRetention }) {
  const { noun, Noun, Adverb } = words(data);
  const bars = data.active.map((a, index) => ({
    key: a.start,
    label: shortDate(a.start),
    title: `${data.period === "week" ? "Week of " : ""}${shortDate(a.start)}${
      index === data.active.length - 1 ? " (so far)" : ""
    }`,
    newUsers: a.newUsers,
    returningUsers: a.returningUsers,
  }));
  return (
    <ChartCard
      title={`${Adverb} active users`}
      description={`Users who used the app each ${noun}. The last ${noun} isn't over yet.`}
    >
      <ActiveUsersChart
        label={`Active users per ${noun}`}
        bars={bars}
        ticks={countTicks(
          Math.max(...bars.map((b) => b.newUsers + b.returningUsers), 0),
        )}
      />
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium">
          Show as a table
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full max-w-md text-left tabular-nums">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1.5 pr-4 font-medium">{Noun}</th>
                <th className="px-4 text-right font-medium">New</th>
                <th className="px-4 text-right font-medium">Returning</th>
                <th className="pl-4 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((b) => (
                <tr key={b.key} className="border-t border-border">
                  <td className="py-1.5 pr-4">{b.title}</td>
                  <td className="px-4 text-right">{b.newUsers}</td>
                  <td className="px-4 text-right">{b.returningUsers}</td>
                  <td className="pl-4 text-right">
                    {b.newUsers + b.returningUsers}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </ChartCard>
  );
}

/** Retention by when users joined. */
function CohortCard({ data }: { data: AdminRetention }) {
  const { noun, Noun } = words(data);
  return (
    <ChartCard
      className="lg:col-span-2"
      title={`By ${noun} joined`}
      description="Each row is the users who joined then, and the share who came back later. Empty where it's too soon, or before use was recorded."
    >
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-sm tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1.5 pr-3 text-left font-medium whitespace-nowrap">
                Joined
              </th>
              <th className="px-3 text-right font-medium">Users</th>
              {data.curve.map((p) => (
                <th
                  key={p.period}
                  className="min-w-12 px-1 text-center font-medium"
                  aria-label={`${Noun} ${p.period}`}
                >
                  {data.period === "day" ? "D" : "W"}
                  {p.period}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.cohorts.map((cohort) => (
              <tr key={cohort.start}>
                <th className="py-1.5 pr-3 text-left font-medium whitespace-nowrap">
                  {shortDate(cohort.start)}
                </th>
                <td className="px-3 text-right text-muted-foreground">
                  {cohort.size}
                </td>
                {cohort.retained.map((retained, index) => {
                  const share =
                    retained === null ? null : percent(retained, cohort.size);
                  return (
                    <td
                      key={index}
                      className="rounded-sm text-center"
                      title={
                        share === null
                          ? undefined
                          : `${retained} of ${cohort.size} users`
                      }
                      // One hue, stronger for more; the number is always
                      // readable on it, so it stops at 70%.
                      style={
                        share === null
                          ? undefined
                          : {
                              background: `color-mix(in srgb, var(--color-chart-green) ${share * 0.7}%, var(--color-muted))`,
                            }
                      }
                    >
                      {share === null ? "" : `${share}%`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

function ChartCard({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
