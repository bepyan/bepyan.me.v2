import type { Slot } from './block-gap';
import { BLANK_LINE } from './session';

const DRAFT_KEY = 'post-editor:draft';

export interface Draft {
  file: string;
  /** 글 제목이면 null, 새 블록이면 넣을 위치 */
  start: number | null;
  side?: Slot['side'];
  /** 새 블록이면 기준 블록의 원문 */
  expected: string;
  text: string;
  anchor: number;
  /** 저장을 요청했다면 저장에 성공했을 때의 파일 내용 */
  savedSource?: string;
}

interface DraftStore {
  save: (draft: Omit<Draft, 'file'>) => void;
  take: () => Draft | undefined;
  clear: () => void;
  keepLost: (text: string) => void;
  readLost: () => string | null;
  clearLost: () => void;
}

export const createDraftStore = (file: string): DraftStore => {
  const lostKey = `post-editor:lost-draft:${file}`;
  const clear = () => sessionStorage.removeItem(DRAFT_KEY);
  const readLost = () => sessionStorage.getItem(lostKey);

  return {
    save: (draft) =>
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, file })),
    take: () => {
      const stored = sessionStorage.getItem(DRAFT_KEY);
      if (!stored) return undefined;
      const draft = JSON.parse(stored) as Draft;
      if (draft.file !== file) return undefined;
      clear();
      return draft;
    },
    clear,
    keepLost: (text) => {
      if (text === BLANK_LINE) return;
      const previous = readLost();
      sessionStorage.setItem(
        lostKey,
        previous ? `${previous}\n\n${text}` : text,
      );
    },
    readLost,
    clearLost: () => sessionStorage.removeItem(lostKey),
  };
};
