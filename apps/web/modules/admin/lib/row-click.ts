/** True when a row click landed on a control inside the row. */
export function rowClickIgnored(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      "a, button, label, [role='menuitem'], [role='checkbox'], [role='switch'], [data-slot='checkbox'], [data-slot='switch']",
    )
  )
    return true;
  const field = target.closest("input, textarea, select");
  return field instanceof HTMLInputElement ||
    field instanceof HTMLTextAreaElement ||
    field instanceof HTMLSelectElement
    ? !field.disabled
    : false;
}
