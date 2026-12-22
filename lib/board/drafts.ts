// 임시저장은 이 브라우저에만 보관한다(서버로 보내지 않음). 사용자별로 나누고 최근 20개까지.
import type { BoardKey } from "./boards";

export type Draft = { id: string; board: BoardKey; title: string; content: string; savedAt: string };
const MAX = 20;
const key = (userId: string) => `gw-board-drafts:${userId}`;

export function loadDrafts(userId: string): Draft[] {
  try {
    const list = JSON.parse(localStorage.getItem(key(userId)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// 저장 공간이 없거나 막혀 있으면 false
export function storeDrafts(userId: string, drafts: Draft[]): boolean {
  try {
    localStorage.setItem(key(userId), JSON.stringify(drafts.slice(0, MAX)));
    return true;
  } catch {
    return false;
  }
}
