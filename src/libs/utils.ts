import { tz } from '@date-fns/tz';
import { type ClassValue, clsx } from 'clsx';
import { format } from 'date-fns';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const kst = tz('Asia/Seoul');

/** 빌드 머신 타임존과 무관하게 KST 기준으로 포맷 */
export function formatDate(date: string | Date | number, pattern: string) {
  return format(date, pattern, { in: kst });
}

export const isProd = import.meta.env.PROD;
export const isDev = import.meta.env.DEV;

export function removeTrailingSlash(path: string) {
  return path.replace(/(?<=.)\/$/, '');
}

/** 연도별로 묶어 최신 연도부터 반환 */
export function groupByYear<T extends { date: string | Date | number }>(
  list: T[],
): [year: string, items: T[]][] {
  const groups = list.reduce<{ [year: string]: T[] }>((ac, v) => {
    const year = formatDate(v.date, 'yyyy');
    return { ...ac, [year]: [...(ac[year] ?? []), v] };
  }, {});

  return Object.entries(groups).sort(([yearA], [yearB]) => +yearB - +yearA);
}
