import { text } from "@/ui/text";

type Action = (formData: FormData) => void | Promise<void>;

/**
 * FR-4.12: the member's own switch for the group comparison. A plain form: an unchecked box sends
 * nothing, which the server reads as "off".
 */
export function ComparisonToggle({ enabled, action }: { enabled: boolean; action: Action }) {
  return (
    <form action={action} className="gw-card gw-stack">
      <h2>{text.progress.comparison.title}</h2>
      <p>{text.progress.comparison.explain}</p>
      <label className="gw-check">
        <input type="checkbox" name="groupComparison" defaultChecked={enabled} />
        <span>{text.progress.comparison.toggle}</span>
      </label>
      {enabled ? null : <p className="gw-hint">{text.progress.comparison.off}</p>}
      <div className="gw-actions">
        <button type="submit" className="gw-button gw-button--primary">
          {text.progress.comparison.save}
        </button>
      </div>
    </form>
  );
}
