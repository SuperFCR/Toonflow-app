import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { t, translate } from "@code2verse/i18n/vue";
import type { ApprovalOption, PendingApprovalPayload, RunSummaryEvent, RunSummaryPayload } from "./studioRun";

export function summaryLoader(load: (id: string, incremental: boolean, signal: AbortSignal) => Promise<RunSummaryPayload | null>) {
  type Flight = { id: string; controller: AbortController; trailing?: boolean; result: Promise<RunSummaryPayload | null> };
  let active: Flight | undefined;
  function cancel() {
    active?.controller.abort();
    active = undefined;
  }
  async function drain(flight: Flight, incremental: boolean) {
    try {
      for (;;) {
        flight.trailing = undefined;
        const result = await load(flight.id, incremental, flight.controller.signal);
        if (flight.controller.signal.aborted || flight.trailing === undefined) return result;
        incremental = flight.trailing;
      }
    } finally {
      if (active === flight) active = undefined;
    }
  }
  function request(projectId: string, options?: { incremental?: boolean }) {
    const id = projectId.trim();
    if (!id) return Promise.resolve(null);
    const incremental = !!options?.incremental;
    if (active?.id === id) {
      // A full reload wins over any cursor-only invalidations in this burst.
      active.trailing = (active.trailing ?? true) && incremental;
      return active.result;
    }
    cancel();
    const flight: Flight = { id, controller: new AbortController(), result: Promise.resolve(null) };
    active = flight;
    flight.result = drain(flight, incremental);
    return flight.result;
  }
  return { request, cancel };
}

// Unzoned strings are server wall-clock readings. Subtract them in the same time base, regardless of browser timezone.
export function serverStamp(value?: string | null) {
  if (!value) return NaN;
  const iso = value.replace(" ", "T");
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + "Z");
}

export function eventOffsets(events: RunSummaryEvent[], first: number, startedAt?: string | null) {
  const recent = events.filter(e => e.index >= first).sort((a, b) => a.index - b.index);
  const origin = serverStamp(startedAt);
  const base = Number.isFinite(origin) ? origin : serverStamp(recent.find(e => e.ts)?.ts);
  let offset = 0;
  return recent.flatMap((event, index) => {
    const ms = serverStamp(event.ts) - base;
    if (Number.isFinite(ms)) offset = Math.max(offset, ms);
    if (!event.text_zh || event.text_zh === recent[index - 1]?.text_zh) return [];
    return [{ id: `event-${event.index}`, order: offset, sequence: event.index, text: event.text_zh }];
  });
}

/** What one option of a proposal costs, as the card and the confirmation both print it. */
export function approvalPrice({ options, estimate }: PendingApprovalPayload, option: ApprovalOption) {
  const amount = option.estimated_usd ?? option.known_usd;
  const proposed = option.id === options[0].id ? estimate : null;
  const known = amount ?? proposed?.known_usd;
  if (known == null) return translate("费用待定");
  const unknown = (amount == null ? proposed?.unknown_items : option.unknown_items)?.length ?? 0;
  if (!unknown) return formatUsdAmount(known);
  return known ? t`${formatUsdAmount(known)}，另有 ${unknown} 项待定` : translate("费用待定");
}
