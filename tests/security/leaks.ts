// Output inspection for the browser boundary (REQ-024; SC-003, SC-004). Walks any value that is
// about to cross to the browser (a view model, a command result, serialized props) and reports
// every place that holds something a browser must never receive.

/** Keys that name a secret, a session, or a complete private record. */
const SENSITIVE_KEY =
  /(^|_|-)(password|passwd|secret|token|jwt|session|cookie|api_?key|service_?role|invite_?code|email|phone|authorization|refresh|access_?token|user_?metadata|raw|gps|track|heart_?rate|hr)($|_|-)|^(email|user|session|raw)$/i;

/** Values that look like a secret whatever their key is called. */
const SENSITIVE_VALUE: [string, RegExp][] = [
  ["JWT", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ["Supabase key", /\bsb_(secret|publishable)_[A-Za-z0-9_-]{8,}/],
  ["Bearer value", /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/],
  ["email address", /[^\s@]+@[^\s@]+\.[a-z]{2,}/i],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

/** Every path in `value` whose key or text is sensitive. An empty list means the value is clean. */
export function findSensitive(value: unknown, path = "$"): string[] {
  if (typeof value === "string") {
    return SENSITIVE_VALUE.filter(([, pattern]) => pattern.test(value)).map(
      ([label]) => `${path}: ${label}`,
    );
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findSensitive(item, `${path}[${index}]`));
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([key, item]) => [
      ...(SENSITIVE_KEY.test(key) ? [`${path}.${key}: sensitive key`] : []),
      ...findSensitive(item, `${path}.${key}`),
    ]);
  }
  return [];
}
