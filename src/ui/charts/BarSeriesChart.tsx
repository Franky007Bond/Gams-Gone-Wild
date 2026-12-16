"use client";

// Chart adapter (DR-5): the only place that knows about Recharts. Callers pass plain labelled
// values. Every value and label is also printed as text beside the chart, so the data never
// depends on colour or on chart interaction (DESIGN: Progress and charts; NFR-3).
import { Bar, BarChart, ResponsiveContainer, XAxis } from "recharts";

export interface BarPoint {
  /** Text label of the bar, for example "Mon 8". */
  label: string;
  value: number;
  /** The value with its unit as text, for example "1 h 30 min". */
  valueText: string;
}

export function BarSeriesChart({ title, points }: { title: string; points: readonly BarPoint[] }) {
  const summary = points.map((p) => `${p.label}: ${p.valueText}`).join(", ");
  return (
    <figure className="gw-chart">
      <figcaption>{title}</figcaption>
      <div className="gw-chart-plot" role="img" aria-label={`${title}. ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points.map((p) => ({ label: p.label, value: p.value }))}>
            {/* Axis text and line take the mode's tokens; Recharts' default grey fails in dark mode. */}
            <XAxis
              dataKey="label"
              tickLine={false}
              interval="preserveStartEnd"
              tick={{ fill: "var(--gw-on-surface)" }}
              stroke="var(--gw-outline)"
            />
            <Bar
              dataKey="value"
              fill="var(--gw-graphic)"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="gw-chart-values">
        {points.map((p) => (
          <li key={p.label}>
            <span>{p.label}</span> <strong>{p.valueText}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}
