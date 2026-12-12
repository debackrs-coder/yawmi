import type { TaskType } from './types';

export interface TypeMeta {
  label: string;
  color: string;
  icon: string;
}

export const TYPE_META: Record<TaskType, TypeMeta> = {
  study: { label: 'مذاكرة', color: '#22d3ee', icon: 'book' },
  review: { label: 'مراجعة', color: '#a78bfa', icon: 'refresh' },
  work: { label: 'عمل', color: '#38bdf8', icon: 'briefcase' },
  freelance: { label: 'عمل حر', color: '#818cf8', icon: 'laptop' },
  break: { label: 'راحة', color: '#94a3b8', icon: 'coffee' },
  quran: { label: 'قرآن', color: '#34d399', icon: 'quran' },
  other: { label: 'أخرى', color: '#fbbf24', icon: 'star' },
};

export const TASK_TYPES: TaskType[] = [
  'study',
  'review',
  'work',
  'freelance',
  'break',
  'quran',
  'other',
];

export const COLOR_PALETTE = [
  '#22d3ee',
  '#a78bfa',
  '#fbbf24',
  '#34d399',
  '#fb7185',
  '#38bdf8',
  '#818cf8',
  '#f472b6',
  '#fb923c',
  '#94a3b8',
];

export const ICON_OPTIONS = [
  'book',
  'quran',
  'code',
  'refresh',
  'briefcase',
  'laptop',
  'coffee',
  'moon',
  'sun',
  'star',
  'clock',
  'sparkles',
];

export function typeLabel(type: TaskType): string {
  return TYPE_META[type]?.label ?? 'أخرى';
}
