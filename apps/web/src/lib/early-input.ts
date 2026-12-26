/**
 * On a slow connection a visitor can type before the scripts of the page have loaded. React then starts from its own empty
 * state and what was typed would disappear. These two read it from the page before that happens. Nothing is stored or sent.
 */
export type EarlyInput = Record<string, string | string[] | true>;

/** Everything that was filled in so far, by field name. An untouched field is left out; the trap for robots too. */
export function readEarlyInput(form: HTMLFormElement | null): EarlyInput {
  const found: EarlyInput = {};
  if (!form) return found;
  for (const field of Array.from(form.elements)) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) continue;
    if (!field.name || field.name === "website" || field.type === "password" || field.type === "hidden") continue;
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
      if (!field.checked) continue;
      if (field.type === "radio") found[field.name] = field.value;
      else if (!field.hasAttribute("value")) found[field.name] = true;
      else found[field.name] = [...((found[field.name] as string[] | undefined) ?? []), field.value];
    } else if (field.value) found[field.name] = field.value;
  }
  return found;
}

/** Only the named fields, and only those that were filled in. */
export function pickEarly<T extends object>(input: EarlyInput, fields: readonly (keyof T & string)[]): Partial<T> {
  return Object.fromEntries(fields.filter((field) => field in input).map((field) => [field, input[field]])) as Partial<T>;
}
