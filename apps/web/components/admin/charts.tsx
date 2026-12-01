"use client";

import { cn } from "@repo/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { lineRuns, showLabel } from "@/lib/admin/chart";

/** Checked for color blindness and contrast on white (dataviz validator). */
export const RETURNING = "#2f7a43";
export const NEW = "#c98518";

const PLOT_HEIGHT = 220;

interface Column {
  key: string;
  /** Under the axis. */
  label: string;
  /** Read out, and shown while pointing at the column. */
  tooltip: ReactNode;
  description: string;
}

/**
 * Axes, gridlines and one focusable column per position. Pointing at or
 * focusing a column shows its tooltip; `children` draws the marks.
 */
function Plot({
  label,
  columns,
  ticks,
  formatTick,
  children,
}: {
  label: string;
  columns: Column[];
  ticks: number[];
  formatTick: (tick: number) => string;
  children: (active: number | null) => ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = ticks.at(-1) ?? 1;
  const shown = active === null ? undefined : columns[active];
  const center = (index: number) => ((index + 0.5) / columns.length) * 100;

  return (
    <div className="pt-2 pl-11">
      <div className="relative" style={{ height: PLOT_HEIGHT }}>
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-border"
            style={{ bottom: `${(tick / max) * 100}%` }}
          >
            <span className="absolute -left-11 w-9 -translate-y-1/2 text-right text-xs text-muted-foreground tabular-nums">
              {formatTick(tick)}
            </span>
          </div>
        ))}
        {children(active)}
        <ul
          aria-label={label}
          className="absolute inset-0 flex"
          onPointerLeave={() => setActive(null)}
        >
          {columns.map((column, index) => (
            <li
              key={column.key}
              // Focusable, so the values can be read without a pointer.
              tabIndex={0}
              aria-label={column.description}
              className="h-full flex-1 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onPointerEnter={() => setActive(index)}
              onPointerDown={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
            />
          ))}
        </ul>
        {shown && active !== null ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-10 w-max max-w-48 rounded-md border border-border bg-card px-3 py-2 text-sm shadow-overlay"
            style={{
              left: `${center(active)}%`,
              // Stays inside the plot: left-aligned at the left edge, and so on.
              transform: `translateX(-${center(active)}%)`,
            }}
          >
            {shown.tooltip}
          </div>
        ) : null}
      </div>
      <div aria-hidden="true" className="relative mt-2 h-5">
        {columns.map((column, index) => (
          <span
            key={column.key}
            className={cn(
              "absolute -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground",
              showLabel(index, columns.length, 7) ? "" : "hidden",
              // Fewer on phones.
              showLabel(index, columns.length, 4) ? "" : "max-sm:hidden",
            )}
            style={{ left: `${center(index)}%` }}
          >
            {column.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function TooltipRow({
  color,
  value,
  name,
}: {
  color: string;
  value: string;
  name: string;
}) {
  return (
    <p className="flex items-center gap-2">
      <span className="h-0.5 w-3" style={{ background: color }} />
      <strong className="font-semibold">{value}</strong>
      <span className="text-muted-foreground">{name}</span>
    </p>
  );
}

export interface RetentionPoint {
  key: string;
  label: string;
  title: string;
  /** 0-100; null when it's too soon or unknown. */
  value: number | null;
  retained: number;
  eligible: number;
}

/** Share of users back in each period after joining. */
export function RetentionChart({
  label,
  points,
}: {
  label: string;
  points: RetentionPoint[];
}) {
  const x = (index: number) => ((index + 0.5) / points.length) * 100;
  const runs = lineRuns(points.map((point) => point.value));
  const last = runs.at(-1)?.at(-1);
  const detail = (p: RetentionPoint) =>
    p.value === null
      ? "No result yet"
      : `${p.value}%, ${p.retained} of ${p.eligible}`;

  return (
    <Plot
      label={label}
      ticks={[0, 25, 50, 75, 100]}
      formatTick={(tick) => `${tick}%`}
      columns={points.map((point) => ({
        key: point.key,
        label: point.label,
        description: `${point.title}: ${detail(point)}`,
        tooltip: (
          <>
            <p className="mb-1 text-xs text-muted-foreground">{point.title}</p>
            {point.value === null ? (
              <p className="text-muted-foreground">No result yet</p>
            ) : (
              <TooltipRow
                color={RETURNING}
                value={`${point.value}%`}
                name={`${point.retained} of ${point.eligible}`}
              />
            )}
          </>
        ),
      }))}
    >
      {(active) => (
        <div aria-hidden="true" className="absolute inset-0">
          {active !== null ? (
            <div
              className="absolute inset-y-0 border-l border-muted-foreground/50"
              style={{ left: `${x(active)}%` }}
            />
          ) : null}
          <svg
            className="absolute inset-0 size-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {runs.map((run) => (
              <polyline
                key={run[0]?.index}
                points={run
                  .map((p) => `${x(p.index)},${100 - p.value}`)
                  .join(" ")}
                fill="none"
                stroke={RETURNING}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {runs.flat().map((p) => (
            <span
              key={p.index}
              className="absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-card"
              style={{
                left: `${x(p.index)}%`,
                bottom: `${p.value}%`,
                background: RETURNING,
              }}
            />
          ))}
          {last && last.index > 0 ? (
            <span
              className="absolute -translate-x-1/2 text-sm font-semibold"
              style={{
                left: `${x(last.index)}%`,
                bottom: `calc(${last.value}% + 10px)`,
              }}
            >
              {last.value}%
            </span>
          ) : null}
        </div>
      )}
    </Plot>
  );
}

export interface ActiveBar {
  key: string;
  label: string;
  title: string;
  newUsers: number;
  returningUsers: number;
}

/** Users per day or week: returning ones, with new ones on top. */
export function ActiveUsersChart({
  label,
  bars,
  ticks,
}: {
  label: string;
  bars: ActiveBar[];
  ticks: number[];
}) {
  const max = ticks.at(-1) ?? 1;
  return (
    <>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        {[
          [NEW, "New (joined then)"],
          [RETURNING, "Returning"],
        ].map(([color, name]) => (
          <li key={name} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-3 rounded-[3px]"
              style={{ background: color }}
            />
            {name}
          </li>
        ))}
      </ul>
      <Plot
        label={label}
        ticks={ticks}
        formatTick={(tick) => tick.toLocaleString("en-US")}
        columns={bars.map((bar) => ({
          key: bar.key,
          label: bar.label,
          description: `${bar.title}: ${bar.newUsers} new, ${bar.returningUsers} returning`,
          tooltip: (
            <>
              <p className="mb-1 text-xs text-muted-foreground">{bar.title}</p>
              <TooltipRow
                color={NEW}
                value={bar.newUsers.toLocaleString("en-US")}
                name="new"
              />
              <TooltipRow
                color={RETURNING}
                value={bar.returningUsers.toLocaleString("en-US")}
                name="returning"
              />
            </>
          ),
        }))}
      >
        {(active) => (
          <div aria-hidden="true" className="absolute inset-0 flex">
            {bars.map((bar, index) => (
              <div
                key={bar.key}
                className={cn(
                  "flex h-full flex-1 flex-col items-center justify-end gap-[2px] px-[2px] transition-opacity",
                  active !== null && active !== index && "opacity-50",
                )}
              >
                {bar.newUsers > 0 ? (
                  <span
                    className="w-full max-w-6 rounded-t-[4px]"
                    style={{
                      height: `${(bar.newUsers / max) * 100}%`,
                      background: NEW,
                    }}
                  />
                ) : null}
                {bar.returningUsers > 0 ? (
                  <span
                    className={cn(
                      "w-full max-w-6",
                      bar.newUsers > 0 ? "" : "rounded-t-[4px]",
                    )}
                    style={{
                      height: `${(bar.returningUsers / max) * 100}%`,
                      background: RETURNING,
                    }}
                  />
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Plot>
    </>
  );
}
