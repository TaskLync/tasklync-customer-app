import { bannerApi } from '../api/banner.api';
import { useAuthStore } from '../../store/auth.store';
import { pktDay } from '../../utils/promoBanners';
import type { BannerEventType } from '../../types/banner.types';

/**
 * Banner analytics, best effort and de-duplicated on the device:
 * each (banner, event) is sent at most once per Karachi day per app session, however often
 * the carousel loops or the screen re-renders. The server de-duplicates again per customer/day,
 * so a replay or a second device cannot inflate the numbers either.
 */
const FLUSH_DELAY_MS = 2500;
const MAX_BATCH = 20;

const sent = new Set<string>();
let queue: { banner_id: string; type: BannerEventType }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  if (!queue.length) return;
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  try {
    await bannerApi.sendEvents(batch);
  } catch {
    // Analytics never disturbs the customer; a lost event is acceptable.
  }
  if (queue.length) schedule();
}

function schedule() {
  if (!timer) timer = setTimeout(flush, FLUSH_DELAY_MS);
}

export function trackBannerEvent(bannerId: string, type: BannerEventType) {
  // Anonymous visitors are not counted (the endpoint needs a customer session).
  if (!useAuthStore.getState().isAuthenticated) return;
  const key = `${pktDay()}:${type}:${bannerId}`;
  if (sent.has(key)) return;
  sent.add(key);
  queue.push({ banner_id: bannerId, type });
  schedule();
}
