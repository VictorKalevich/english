import type { z } from 'zod';
import type {
  CEFR,
  ERROR_KINDS,
  ITEM_GROUPS,
  ITEM_KINDS,
  ITEM_WHY,
  SPEAKING_FORMATS,
  interviewFileSchema,
  itemSchema,
  speakingTaskSchema,
  stageSchema,
  topicSchema,
} from './schema.ts';

export type Item = z.output<typeof itemSchema>;
export type Topic = z.output<typeof topicSchema>;
export type Stage = z.output<typeof stageSchema>;
export type SpeakingTask = z.output<typeof speakingTaskSchema>;
export type InterviewStep = z.output<typeof interviewFileSchema>['steps'][number];

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemGroup = (typeof ITEM_GROUPS)[number];
export type ItemWhy = (typeof ITEM_WHY)[number];
export type Cefr = (typeof CEFR)[number];
export type ErrorKind = (typeof ERROR_KINDS)[number];
export type SpeakingFormat = (typeof SPEAKING_FORMATS)[number];
export type StageId = Stage['id'];

export interface Bilingual {
  en: string;
  ru: string;
}

/** Краткая запись о выражении в манифесте: всё, что нужно очереди и главному экрану без полных текстов. */
export interface ItemIndexEntry {
  id: string;
  topic: string;
  stage: StageId;
  group: ItemGroup;
  why: ItemWhy;
  kind: ItemKind;
  errorKind?: ErrorKind;
}

export interface TopicIndexEntry {
  id: string;
  stage: StageId;
  order: number;
  title: Bilingual;
  benefit: Bilingual;
  items: string[];
  file: string;
}

export interface SpeakingIndexEntry {
  id: string;
  stage: StageId;
  format: SpeakingFormat;
}

export interface Manifest {
  version: string;
  stages: Stage[];
  topics: TopicIndexEntry[];
  items: ItemIndexEntry[];
  speaking: SpeakingIndexEntry[];
  speakingFiles: Record<string, string>;
  /** Нет в манифесте, который сохранён на устройстве до появления дорожки. */
  interview?: InterviewStep[];
}

/** Индекс для Worker'а: проверка событий и целевое удержание. */
export interface WorkerContentIndex {
  version: string;
  subjects: Record<string, { stage: StageId; group: ItemGroup | 'speaking'; kind: ItemKind | SpeakingFormat; topic?: string }>;
}
