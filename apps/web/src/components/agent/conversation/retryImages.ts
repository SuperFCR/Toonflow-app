import type { C2dEstimateResponse } from "@code2verse/node-shared/c2dCost";
import type { RetryImage } from "@/stores/directorThread";

type Quote = (card: RetryImage, signal?: AbortSignal) => Promise<C2dEstimateResponse>;
export type ImageResult = { ok: boolean; circuitBroken?: boolean; card?: { status: string } };

export async function previewQuotes(cards: RetryImage[], quote: Quote, signal: AbortSignal) {
  const rows: C2dEstimateResponse[] = [];
  let next = 0;
  async function worker() {
    while (next < cards.length) {
      signal.throwIfAborted();
      const index = next++;
      rows[index] = await quote(cards[index]!, signal);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, cards.length) }, worker));
  return rows;
}

export async function retryImages(cards: RetryImage[], agreed: C2dEstimateResponse[], options: {
  prepare: (card: RetryImage, index: number) => Promise<C2dEstimateResponse>;
  generate: (card: RetryImage, token: string) => Promise<ImageResult>;
  changed: string;
  /** Asked before each image: the user ended the batch after the last one. */
  stopped: () => boolean;
  progress: { done: number; failedCards: string[] };
}) {
  // Signing a later card before this write completes would bind it to the previous fingerprint.
  for (const [index, card] of cards.entries()) {
    if (options.stopped()) return;
    const fresh = await options.prepare(card, index);
    const price = fresh.estimate.total;
    const original = agreed[index]!.estimate;
    const newImpact = fresh.estimate.dirtyVideoCalls?.some(id => !original.dirtyVideoCalls?.includes(id));
    if (newImpact || !fresh.estimateToken || !((price.max_usd ?? Infinity) <= (original.total.max_usd ?? -1) + 1e-6 &&
      price.unknown_parts <= original.total.unknown_parts)) throw new Error(options.changed);
    const result = await options.generate(card, fresh.estimateToken);
    if (!result.ok || result.circuitBroken || result.card?.status !== "ready") options.progress.failedCards.push(card.title);
    else options.progress.done++;
  }
}
