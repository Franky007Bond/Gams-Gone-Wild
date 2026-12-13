import Link from "next/link";
import { ANALYSIS_RANGES, type AnalysisRange } from "@/domain/training";
import { text } from "@/ui/text";

/** The 7 days / 4 weeks / since start switch (FR-4.1). Plain links, so it works without script. */
export function RangeControls({ current }: { current: AnalysisRange }) {
  return (
    <nav aria-label={text.progress.rangeLabel}>
      <ul className="gw-chips">
        {ANALYSIS_RANGES.map((range) => (
          <li key={range}>
            <Link
              href={`/progress?range=${range}`}
              className="gw-button gw-button--secondary"
              aria-current={range === current ? "page" : undefined}
            >
              {text.progress.ranges[range]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
