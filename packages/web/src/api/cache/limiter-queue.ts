/**
 * Which queued read starts next (`createApiLimiter`): decisions on the queues and the permits free, the time handed in.
 *
 * Fairness: first in, first out within a lane. The read at the head of the first lane with a queue starts when its
 * permits are free. A head that does not fit (a read of several permits, the bundled cards') lets the reads behind it
 * that fit in the permits free start past it, in lane order and then queue order, for `wideBypassMs` from its queueing
 * (`WEB_LIMITER_WIDE_BYPASS_MS`); past that, no read behind it, in its lane or a later one, starts before it does, so
 * the permits coming back are reserved for it, and so for every queued read that does not fit and has waited that
 * long, the head or not: such a read waits its bypass time plus the time the reads in flight take to answer, besides
 * what lane order and the card lane's fair share put ahead of it (an earlier lane's reads, the head a page holding
 * fewer card permits gets), never an endless stream of one-permit reads filling around it, and the permits it cannot
 * use yet are not left idle meanwhile. 0 is strictly first in, first out (the rollback). A read of an earlier lane still
 * goes ahead of it (lane order), as it always did; every wait ends at the read's deadline. Permits equal to `max` are
 * valid but slow: such a read starts only on an idle limiter and holds back the card and background lanes behind it,
 * so `max` should be at least twice the bundle's permits (`WEB_PLACE_CARDS_BUNDLE_PERMITS`; the deploy's pairing rule).
 *
 * The card lane's fair share: the lane's head is chosen again
 * at every start and every queued card read, as the queued card read of the page holding the fewest card permits in
 * flight, the earliest of those (the page is `ownerOf`, the request the read runs for; every read outside a request is
 * charged to one shared page of its own, so such reads compete as one page and are counted for what they hold). So:
 *  - a read whose page holds no card permits is never passed by a later read;
 *  - one page's reads keep their order;
 *  - a read may be passed while it waits, even at the head (a station page's bundle waiting for its 4 permits is passed
 *    by a later read of a page holding fewer, which starts in a permit free); its wait is still bounded by its deadline,
 *    and once its page's other reads have answered it holds none and is passed no more.
 * A page that queues all its card reads at once (a station page: its own ten and the bundle) thus no longer stands its
 * whole burst ahead of a page with one card read (a charging or a place page: the bundle), which before waited out the
 * burst and failed at its deadline (prod 2026-12-09: a charging page's one lost read, the bundle, the page answered at
 * its budget).
 */

/** Who a read is for: the page's own (`first`), a card of a page (`card`), or a held list no visitor waits on (`background`). */
export type ApiLane = "first" | "card" | "background";
/** The lanes in the order their queued reads start. */
const LANES: readonly ApiLane[] = ["first", "card", "background"];

/** One queued read: the permits it asks, the page it is charged to and when it was queued. */
export type Queued = { readonly permits: number; readonly owner: object; readonly queuedAt: number };
export type Queues<W extends Queued> = Readonly<Record<ApiLane, W[]>>;
/** The permits taken, of all and of the background lane, and the most each may take. */
export type Permits = { readonly max: number; readonly backgroundMax: number; readonly inFlight: number; readonly background: number };

/** Whether a read of `permits` may start in the permits free. */
export const fits = (p: Permits, lane: ApiLane, permits: number): boolean => p.inFlight + permits <= p.max && (lane !== "background" || p.background + permits <= p.backgroundMax);

/** Whether a queued read is ahead of a new one of this lane. */
export const isBehind = (q: Queues<Queued>, lane: ApiLane): boolean => LANES.slice(0, LANES.indexOf(lane) + 1).some((l) => q[l].length > 0);

/** A lane's head: its earliest read, or on the card lane the earliest of the page holding the fewest card permits. */
function headOf(lane: ApiLane, q: readonly Queued[], heldBy: (owner: object) => number): number {
  if (lane !== "card") return 0;
  let best = 0;
  for (let i = 1; i < q.length; i++) if (heldBy(q[i]!.owner) < heldBy(q[best]!.owner)) best = i;
  return best;
}

type Place = { readonly lane: ApiLane; readonly i: number };

/**
 * The first queued read from lane `lane` on that fits, in lane order then queue order (asked when the lane's head does
 * not fit, so it is never the head); none past a read that does not fit and has waited its bypass time, the head or not
 * (a later lane's bundle behind a young head of an earlier lane, or a bundle the fair share does not make the head): the
 * permits are reserved for every such read, not for the head alone.
 */
function fitBehind(queues: Queues<Queued>, permits: Permits, lane: ApiLane, wideBypassMs: number, at: number): Place | undefined {
  for (const l of LANES.slice(LANES.indexOf(lane))) {
    for (const [i, w] of queues[l].entries()) {
      if (fits(permits, l, w.permits)) return { lane: l, i };
      if (at - w.queuedAt >= wideBypassMs) return undefined;
    }
  }
  return undefined;
}

/** The queued read that starts next at the time `at`, or undefined while none may. `heldBy`: the card permits a page holds. */
export function nextStart(queues: Queues<Queued>, permits: Permits, heldBy: (owner: object) => number, wideBypassMs: number, at: number): Place | undefined {
  const lane = LANES.find((l) => queues[l].length > 0);
  if (lane === undefined) return undefined;
  const i = headOf(lane, queues[lane], heldBy);
  const head = queues[lane][i]!;
  if (fits(permits, lane, head.permits)) return { lane, i };
  return at - head.queuedAt >= wideBypassMs ? undefined : fitBehind(queues, permits, lane, wideBypassMs, at);
}
