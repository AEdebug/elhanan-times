// Today's real date on every page.
export function fillDates() {
  const now = new Date();
  const long = now.toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const short = now.toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' });
  document.querySelectorAll('.js-date').forEach((el) => { el.textContent = long; });
  document.querySelectorAll('.js-date-short').forEach((el) => { el.textContent = short; });
  document.querySelectorAll('.js-year').forEach((el) => { el.textContent = String(now.getFullYear()); });
}
