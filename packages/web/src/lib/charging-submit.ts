/**
 * 2.4.4 review B2: the charging filter (`form.evf`) has no Apply button with scripts on (it is in <noscript>), so a
 * change sends the form, on EVERY page it can render, not only inside a card that refreshes in place. ONE rule, carried
 * by two scripts and never by both on one page: the refresh script applies it to a form it does not re-fetch in place
 * (`card-refresh/charging.ts`), and on a page without that script the stand-alone `evf` script applies it to every form
 * (`chargingSubmitScript`, decided by `needsChargingSubmit`). A box the page has disabled sends nothing;
 * `requestSubmit` keeps the form's own submit event (and its hidden inputs), `submit` is an older browser's.
 */
export const evSubmit = (e: Event): void => {
  const t = e.target as HTMLInputElement | null;
  const form = t?.closest?.<HTMLFormElement>("form.evf");
  if (!t || !form || t.disabled) return;
  if (typeof form.requestSubmit === "function") form.requestSubmit();
  else form.submit();
};
/** The stand-alone script: one delegated listener, so a card swapped in later is covered. */
export function submitOnChange(): void {
  document.addEventListener("change", evSubmit);
}
