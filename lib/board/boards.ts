// FEAT-019: 게시판 종류와 쓰기 권한. 같은 규칙이 DB 정책(board_posts_insert)에도 있어서, 여기 값은 화면 표시와 안내용이다.
export type BoardKey = "notice" | "news" | "team";

export const BOARDS: Record<BoardKey, { label: string; description: string }> = {
  notice: { label: "전사 공지", description: "관리자·대표·팀장이 올리는 공식 공지입니다." },
  news: { label: "전사 알림", description: "전 직원이 자유롭게 소식을 올립니다." },
  team: { label: "우리 부서 게시판", description: "같은 부서 직원과 관리자만 볼 수 있습니다." },
};

export const isBoardKey = (v: string | undefined): v is BoardKey => v === "notice" || v === "news" || v === "team";

const isManager = (role: string | null | undefined) => role === "admin" || role === "ceo" || role === "leader";
export const canPin = isManager;
export function canWriteBoard(board: BoardKey, role: string | null | undefined, team: string | null | undefined): boolean {
  if (board === "notice") return isManager(role);
  if (board === "team") return Boolean(team);
  return true;
}

export const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_FILES = 10;
export const formatSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
