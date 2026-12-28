import type { PersonalCard } from './personal.ts';
import type { MemoryState } from './srs/apply-event.ts';

/** Типы ответов API (contracts/api.md), общие для Worker'а и клиента. */
export interface Learner {
  firstDay: string | null;
  currentStage: 1 | 2;
  voiceUri: string | null;
  autoplay: boolean;
}

export interface StudyDay {
  dayKey: string;
  portions: number;
  activeSeconds: number;
  reviews: number;
  news: number;
  speaking: number;
  recommendedPortions: number | null;
  minimal: boolean;
}

export interface StateResponse {
  user: { id: string; email: string; name: string; image?: string | null; isAdmin: boolean };
  learner: Learner;
  states: MemoryState[];
  days: StudyDay[];
  cards: PersonalCard[];
  contentVersion: string;
  serverTime: string;
}

export interface CardsResponse {
  cards: PersonalCard[];
}

/** Чьи ответы в пачке: сервер не примет их, если вошёл уже другой ученик (specs/016-cloudflare-load, FR-128). */
export const OWNER_HEADER = 'x-owner';

export interface EventsResponse {
  accepted: string[];
  duplicates: string[];
  rejected: Array<{ id: string; reason: string }>;
  states: MemoryState[];
  learner: Learner;
  days: StudyDay[];
}
