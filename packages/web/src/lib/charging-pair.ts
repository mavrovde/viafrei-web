/**
 * One `key=value` pair of the charging filter in an address (#1081), as the browser's scripts carry it on: the cards'
 * refresh and the place island's asks. A module of its own, so neither script takes the server's half of the filter
 * with it; `test/charging-filter-1081.test.ts` holds its keys equal to `CHARGING_FILTER_KEYS`.
 */
export const CHARGING_PAIR = /^ev_(?:op|kw|plug|free|term)=[A-Za-z0-9%,._-]{1,200}$/;
