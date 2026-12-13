import { parseRange } from "@/domain/training";
import { readOwnAnalysis } from "@/server/analysis/commands";
import { Analysis } from "@/ui/progress/Analysis";
import { ComparisonToggle } from "@/ui/progress/ComparisonToggle";
import { RangeControls } from "@/ui/progress/RangeControls";
import { text } from "@/ui/text";
import { groupComparisonAction } from "./actions";

export const metadata = { title: text.progress.title };

export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string | string[] }>;
}) {
  // The query value is untrusted: anything unknown falls back to the default range.
  const range = parseRange((await searchParams).range);
  const view = await readOwnAnalysis(range);
  return (
    <div className="gw-stack">
      <h1>{text.progress.title}</h1>
      <RangeControls current={view.range} />
      <Analysis view={view} />
      <ComparisonToggle enabled={view.comparison !== null} action={groupComparisonAction} />
    </div>
  );
}
