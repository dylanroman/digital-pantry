import { Card, CardContent, CardDescription, CardHeader } from "@repo/ui/card";
import { cn } from "@repo/ui/lib/utils";
import { ChartLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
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

const PERIODS = [
  { value: "week", label: "Weekly" },
  { value: "day", label: "Daily" },
] as const;

/** Joining itself: everyone, by definition. */
const start = (users: number): RetentionPoint => ({
  key: "0",
  label: "Joined",
  title: "Joined",
  value: users > 0 ? 100 : null,
  retained: users,
  eligible: users,
});

export default async function RetentionPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const period = (await searchParams).period === "day" ? "day" : "week";
  const [{ data: stats }, { data }] = await Promise.all([
    adminApi<AdminStats>("/admin/stats"),
    adminApi<AdminRetention>("/admin/retention", { query: { period } }),
  ]);
  const noun = period === "day" ? "day" : "week";
  const Noun = period === "day" ? "Day" : "Week";
  const points = [
    start(stats.users),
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
  const bars = data.active.map((a, index) => ({
    key: a.start,
    label: shortDate(a.start),
    title: `${period === "week" ? "Week of " : ""}${shortDate(a.start)}${
      index === data.active.length - 1 ? " (so far)" : ""
    }`,
    newUsers: a.newUsers,
    returningUsers: a.returningUsers,
  }));

  return (
    <>
      <AdminHeader email={stats.email} current="/admin/retention" />
      <nav aria-label="Period" className="mb-4 flex gap-2">
        {PERIODS.map(({ value, label }) => (
          <Link
            key={value}
            href={
              value === "week"
                ? "/admin/retention"
                : "/admin/retention?period=day"
            }
            aria-current={value === period ? "true" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              value === period
                ? "border-primary bg-primary text-primary-foreground"
                : "border-input bg-card hover:bg-muted",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      {data.trackedSince === null ? (
        <EmptyState
          icon={<ChartLine aria-hidden="true" />}
          title="Nothing recorded yet"
          description="The charts start once someone uses the app."
        />
      ) : (
        <div className="grid gap-6">
          <ChartCard
            title="Users who keep coming back"
            description={`Of the users who finished each ${noun} after joining, the share who used the app in it.`}
          >
            {hasResults ? (
              <RetentionChart
                label={`Share of users back in each ${noun} after joining`}
                points={points}
              />
            ) : (
              <p className="rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
                No results yet. Use has been recorded since{" "}
                {shortDate(data.trackedSince)}, and a {noun} counts once
                it&apos;s over, so the first results take about{" "}
                {period === "day" ? "two days" : "one to two weeks"}.
              </p>
            )}
          </ChartCard>

          <ChartCard
            title="Active users"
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

          <ChartCard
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
                        {period === "day" ? "D" : "W"}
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
                          retained === null
                            ? null
                            : percent(retained, cohort.size);
                        return (
                          <td
                            key={index}
                            className="rounded-sm text-center"
                            title={
                              share === null
                                ? undefined
                                : `${retained} of ${cohort.size} users`
                            }
                            // One hue, darker for more; the number is always
                            // readable on it, so it stops at 70%.
                            style={
                              share === null
                                ? undefined
                                : {
                                    background: `color-mix(in srgb, #2f7a43 ${share * 0.7}%, var(--color-muted))`,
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

          <p className="text-sm text-muted-foreground">
            Recorded since {shortDate(data.trackedSince)}: the days each person
            used the app, not what they did. Dates are UTC, weeks start on
            Monday, and deleted users aren&apos;t counted.
          </p>
        </div>
      )}
    </>
  );
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
