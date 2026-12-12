export type TaskType =
  | 'study'
  | 'review'
  | 'work'
  | 'freelance'
  | 'break'
  | 'quran'
  | 'other';

/** 0 = الأحد ... 6 = السبت (نفس ترتيب Date.getDay) */
export type WeekDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Task {
  id: string;
  title: string;
  description?: string;
  type: TaskType;
  days: number[];
  /** بصيغة HH:MM */
  start: string;
  /** بصيغة HH:MM — يمكن أن يكون بعد منتصف الليل */
  end: string;
  color: string;
  icon: string;
  notify: boolean;
  /** دقائق التنبيه المسبق */
  notifyBefore: number;
  /** مهام ثابتة لا تتغير عند إعادة ضبط بقية الجدول (تسميع القرآن) */
  fixed?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type OccurrenceStatus = 'completed' | 'skipped';

export interface TaskOverride {
  key: string; // `${date}#${taskId}`
  taskId: string;
  /** تاريخ بداية المهمة (YYYY-MM-DD) */
  date: string;
  status?: OccurrenceStatus;
  at?: number;
  /** دقائق تأجيل (تؤخر البداية والنهاية) */
  postponeMinutes?: number;
  /** تمديد النهاية بالمللي ثانية (إيقاف مؤقت ثم استئناف) */
  extendMs?: number;
  /** بيانات ثابتة للإحصاءات حتى لو تغيرت المهمة */
  title: string;
  type: TaskType;
  minutes: number;
}

export interface PauseState {
  key: string;
  pausedAt: number;
}

export type ThemeMode = 'dark' | 'light';

export interface AccountActionInput {
  email: string;
  password: string;
}

/** نغمة رفعها المستخدم من الهاتف، محفوظة داخل التطبيق */
export interface CustomSound {
  name: string;
  /** data URL لملف صوتي */
  dataUrl: string;
}

export interface AppSettings {
  theme: ThemeMode;
  sound: 'soft' | 'bell' | 'chime' | 'custom' | 'none';
  /** النغمة المختارة من الهاتف */
  customSound?: CustomSound | null;
  vibration: boolean;
  notifications: boolean;
  defaultNotifyBefore: number;
  sleepGoalHours: number;
}

export interface BackupFile {
  app: 'yawmi';
  version: 1;
  exportedAt: string;
  tasks: Task[];
  settings: AppSettings;
  overrides: TaskOverride[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  sound: 'soft',
  vibration: true,
  notifications: true,
  defaultNotifyBefore: 10,
  sleepGoalHours: 8,
};
