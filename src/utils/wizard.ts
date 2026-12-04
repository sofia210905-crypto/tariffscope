/** Мастер подбора: вопросы и варианты ответов. Сам расчёт баллов выполняет сервер
 *  (POST /api/recommendations, backend/app/services/recommend.py) — в ВКР его заменят методы МАИ / TOPSIS. */

export interface WizardAnswers {
  internet: 'low' | 'mid' | 'high' | 'unlim';
  calls: 'few' | 'mid' | 'many';
  budget: 500 | 800 | 1200 | null;
  operator: string | null;
}

export interface WizardOption<V> {
  value: V;
  label: string;
  hint?: string;
}

export interface WizardStep<K extends keyof WizardAnswers = keyof WizardAnswers> {
  key: K;
  title: string;
  options: WizardOption<WizardAnswers[K]>[];
}

export const WIZARD_STEPS: WizardStep[] = [
  {
    key: 'internet',
    title: 'Сколько интернета вы тратите в месяц?',
    options: [
      { value: 'low', label: 'Немного', hint: 'мессенджеры и почта, до 10 ГБ' },
      { value: 'mid', label: 'Средне', hint: 'соцсети и музыка, до 30 ГБ' },
      { value: 'high', label: 'Много', hint: 'видео в дороге, 50 ГБ и больше' },
      { value: 'unlim', label: 'Нужен безлимит', hint: 'раздаю интернет, смотрю фильмы' },
    ],
  },
  {
    key: 'calls',
    title: 'Сколько вы разговариваете по телефону?',
    options: [
      { value: 'few', label: 'Почти не звоню', hint: 'до 100 минут' },
      { value: 'mid', label: 'Иногда', hint: 'около 400 минут' },
      { value: 'many', label: 'Много', hint: '1000 минут и больше' },
    ],
  },
  {
    key: 'budget',
    title: 'Какой бюджет в месяц?',
    options: [
      { value: 500, label: 'До 500 ₽' },
      { value: 800, label: 'До 800 ₽' },
      { value: 1200, label: 'До 1200 ₽' },
      { value: null, label: 'Не важно' },
    ],
  },
] as WizardStep[];
