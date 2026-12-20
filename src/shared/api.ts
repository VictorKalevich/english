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
  contentVersion: string;
  serverTime: string;
}

export interface EventsResponse {
  accepted: string[];
  duplicates: string[];
  rejected: Array<{ id: string; reason: string }>;
  states: MemoryState[];
  learner: Learner;
  days: StudyDay[];
}
