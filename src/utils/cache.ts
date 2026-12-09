import type { CardData, MonitorStats, Participant } from '../types';

const PARTICIPANTS_KEY = 'khitan2026_cache_participants_v1';
const MONITOR_KEY = 'khitan2026_cache_monitor_v1';
const CARD_PREFIX = 'khitan2026_cache_card_v1_';

function safeGet<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeSet<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function getCachedParticipants(): Participant[] | null {
  const cached = safeGet<Participant[]>(PARTICIPANTS_KEY);
  return Array.isArray(cached) && cached.length > 0 ? cached : null;
}

export function setCachedParticipants(list: Participant[]): void {
  safeSet(PARTICIPANTS_KEY, list);
}

export function getCachedMonitorStats(): MonitorStats | null {
  return safeGet<MonitorStats>(MONITOR_KEY);
}

export function setCachedMonitorStats(stats: MonitorStats): void {
  safeSet(MONITOR_KEY, stats);
}

export function getCachedCard(id: string): CardData | null {
  return safeGet<CardData>(`${CARD_PREFIX}${id.trim().toUpperCase()}`);
}

export function setCachedCard(card: CardData): void {
  safeSet(`${CARD_PREFIX}${card.id.trim().toUpperCase()}`, card);
}
