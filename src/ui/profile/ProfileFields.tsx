// Display name and avatar fields shared by first-time setup and Settings (FR-1.7, FR-1.8).
// Presentation only: the server validates both (SC-002). Nothing member-typed is rendered as
// markup (SC-010). The avatar picker offers emoji only until approved Astro artwork exists (DQ-1).
import {
  AVATAR_EMOJIS,
  DISPLAY_NAME_MAX_LENGTH,
  type ProfileFieldError,
  type ProfileFieldErrors,
} from "@/domain/profile";
import { text } from "@/ui/text";

export function profileErrorMessage(error: ProfileFieldError): string {
  const t = text.setup.errors;
  if (error === "required") return t.required;
  if (error === "too_long") return t.tooLong;
  return t.invalid;
}

export function ProfileFields({
  errors,
  displayName,
  avatar,
}: {
  errors: ProfileFieldErrors;
  displayName?: string;
  avatar?: string;
}) {
  const nameError = errors.displayName ? profileErrorMessage(errors.displayName) : undefined;
  const avatarError = errors.avatar ? profileErrorMessage(errors.avatar) : undefined;
  return (
    <>
      <label className="gw-field">
        {text.setup.nameLabel}
        <input
          name="displayName"
          type="text"
          autoComplete="nickname"
          required
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          defaultValue={displayName ?? ""}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "displayName-error" : "displayName-hint"}
        />
      </label>
      <p id="displayName-hint" className="gw-hint">
        {text.setup.nameHint}
      </p>
      {nameError ? (
        <p id="displayName-error" className="gw-field-error">
          {nameError}
        </p>
      ) : null}

      <fieldset className="gw-fieldset" aria-describedby={avatarError ? "avatar-error" : undefined}>
        <legend>{text.setup.avatarLegend}</legend>
        <p className="gw-hint">{text.setup.avatarHint}</p>
        <div className="gw-chips">
          {AVATAR_EMOJIS.map((emoji) => (
            <label key={emoji} className="gw-chip gw-chip--number">
              <input
                type="radio"
                name="avatar"
                value={emoji}
                required
                aria-label={`${text.setup.avatarOption} ${emoji}`}
                defaultChecked={avatar === emoji}
              />
              <span aria-hidden="true">{emoji}</span>
            </label>
          ))}
        </div>
        {avatarError ? (
          <p id="avatar-error" className="gw-field-error">
            {avatarError}
          </p>
        ) : null}
      </fieldset>
    </>
  );
}
