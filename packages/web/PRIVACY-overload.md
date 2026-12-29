# A busy server: what is processed

Record under Art. 5(2) GDPR for how viafrei.de answers while its servers
are busy. It is a privacy and compliance assessment, not legal advice.

Until 2026-12-28 this file recorded a check that counted database pages per
client under overload and asked a client past its share for a proof of work
(the data-steward ruling of 2026-11-04, conditions P1-P12, and its amendment
of 2026-11-13, T1-T8). That check is gone, with its count, its cookie, its
key and its interim page. The owner decided: "if the server is busy, it is
busy". The history of this file holds the earlier record.

## What is processed

- **Nothing about the client decides.** Whether a page that reads the
  database is started depends on two measured waits (`src/overload/busy.ts`):
  the delay of the process's event loop and its queue for viafrei-api, once
  for a page's own reads and once for its cards. They hold no address,
  no User-Agent and no identifier. The answer is the same for everybody who
  asks at that moment: a 503 with the measured `Retry-After`; a person's is
  a small page that asks for itself again. The search page is the exception:
  everybody gets it whole, with the message that its results are not
  available, and it does not reload.
- **No cookie, no storage, no count.** Nothing is set or read on the device,
  no request is counted per client, and there is no block list and no
  profile.
- **Two lines per page not started:** `page_busy`, level 40, with the route
  template (never the slug), the measured wait, whose wait it was (`page` or
  `cards`) and the `Retry-After`; and the
  request's own line (`page_loading`, `route_5xx` or `page_degraded`) with the
  status code, the processing time and whether the short notice was shown. No
  address and no User-Agent is in either. A line of level 40 or above can
  reach `error_events`, which are deleted after 30 days.
- **Who asks** (`src/overload/verified-class.ts`) is read from the
  User-Agent and the edge's proof of the address (`x-vf-verified-bot: 1`,
  set by Cloudflare, a client's copy removed) for the length of the request:
  a verified search engine or AI assistant gets the copy held for it instead
  of the 503, and a client that is no person gets no fuel price. The result
  is not stored. Some operational lines (`verified_refused`,
  `crawler_read_again`) show that a verified crawler was involved, not which
  one, and hold no address and no User-Agent. The web application makes no DNS query and
  fetches no range file.
- **The flood limit at the edge** is processing of its own, apart from the
  busy answer: Cloudflare and the web server briefly count the requests per IP
  address and refuse what goes beyond their limit, as protection against mass
  requests. The website application takes no part in it and learns no count.
- **The access log's derived fields** (data-steward ruling of 2026-12-17,
  for the edge's crawler verification in the edge configuration (ops)): each
  access-log line of the website also carries what the server derived about
  the request: whether Cloudflare flagged it as a verified search or AI
  crawler, whether its address lies in the published ranges of the operator
  whose crawler the User-Agent names, the User-Agent's kind (search engine,
  crawler, SEO tool or none), and whether those range lists are at most 14
  days old. They add no purpose and no source: purpose, legal basis and the
  seven-day retention are the access log's (Datenschutzerklärung, section 3,
  "Website viafrei.de").

## Legal basis

Art. 6(1)(f) GDPR: the service's availability to the people who use it. The
measure needs no personal data beyond what every request carries, so the
visitor's interests do not outweigh it.

## Datenschutzerklärung

Section 3, "Schutz vor Überlastung" (`#ueberlastschutz`), says the same and
ships in the same change; section 5 names the one cookie that is left (the
language). Both are pinned by `test/busy-notice.test.ts`.
