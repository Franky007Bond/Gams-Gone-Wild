// The input fields a resource form shares: category, title, link, and either a description (an
// Organizer's entry) or a note (a member's suggestion). Presentation only: the server validates
// every field again (SC-002). The member's text is echoed back only as the value of a field,
// never as markup (SC-010).
import {
  RESOURCE_CATEGORIES,
  RESOURCE_DESCRIPTION_MAX_LENGTH,
  RESOURCE_NOTE_MAX_LENGTH,
  RESOURCE_TITLE_MAX_LENGTH,
  RESOURCE_URL_MAX_LENGTH,
  type ResourceErrors,
  type ResourceField,
} from "@/domain/resources";
import { text } from "@/ui/text";

interface Props {
  idPrefix: string;
  errors: ResourceErrors;
  errorText: Record<ResourceField, string>;
  labels: { category: string; title: string; url: string; extra: string };
  extra: "description" | "note";
  /** Shown as the empty first option so the member has to choose; omitted when pre-filled. */
  chooseCategory?: string;
  urlHint?: string;
  defaults?: Partial<Record<ResourceField, string>>;
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="gw-field-error">
      {message}
    </p>
  );
}

export function ResourceFields({
  idPrefix,
  errors,
  errorText,
  labels,
  extra,
  chooseCategory,
  urlHint,
  defaults = {},
}: Props) {
  const id = (name: string) => `${idPrefix}-${name}`;
  const invalid = (field: ResourceField) => (errors[field] ? true : undefined);
  const describedBy = (field: ResourceField, hint?: string) =>
    errors[field] ? id(`${field}-error`) : hint;

  return (
    <>
      <div className="gw-field">
        <label htmlFor={id("category")}>{labels.category}</label>
        <select
          id={id("category")}
          name="category"
          required
          defaultValue={defaults.category ?? ""}
          aria-invalid={invalid("category")}
          aria-describedby={describedBy("category")}
        >
          {chooseCategory ? <option value="">{chooseCategory}</option> : null}
          {RESOURCE_CATEGORIES.map((key) => (
            <option key={key} value={key}>
              {text.resources.categories[key]}
            </option>
          ))}
        </select>
        {errors.category ? (
          <FieldError id={id("category-error")} message={errorText.category} />
        ) : null}
      </div>

      <div className="gw-field">
        <label htmlFor={id("title")}>{labels.title}</label>
        <input
          id={id("title")}
          name="title"
          type="text"
          required
          maxLength={RESOURCE_TITLE_MAX_LENGTH}
          defaultValue={defaults.title ?? ""}
          aria-invalid={invalid("title")}
          aria-describedby={describedBy("title")}
        />
        {errors.title ? <FieldError id={id("title-error")} message={errorText.title} /> : null}
      </div>

      <div className="gw-field">
        <label htmlFor={id("url")}>{labels.url}</label>
        <input
          id={id("url")}
          name="url"
          type="url"
          inputMode="url"
          autoComplete="off"
          required
          maxLength={RESOURCE_URL_MAX_LENGTH}
          defaultValue={defaults.url ?? ""}
          aria-invalid={invalid("url")}
          aria-describedby={describedBy("url", urlHint ? id("url-hint") : undefined)}
        />
        {urlHint ? (
          <p id={id("url-hint")} className="gw-hint">
            {urlHint}
          </p>
        ) : null}
        {errors.url ? <FieldError id={id("url-error")} message={errorText.url} /> : null}
      </div>

      <div className="gw-field">
        <label htmlFor={id(extra)}>{labels.extra}</label>
        <textarea
          id={id(extra)}
          name={extra}
          rows={3}
          required={extra === "description"}
          maxLength={
            extra === "description" ? RESOURCE_DESCRIPTION_MAX_LENGTH : RESOURCE_NOTE_MAX_LENGTH
          }
          defaultValue={defaults[extra] ?? ""}
          aria-invalid={invalid(extra)}
          aria-describedby={describedBy(extra)}
        />
        {errors[extra] ? <FieldError id={id(`${extra}-error`)} message={errorText[extra]} /> : null}
      </div>
    </>
  );
}
