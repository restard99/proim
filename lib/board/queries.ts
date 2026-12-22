import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { BoardKey } from "./boards";
import { INLINE_IMAGE_NAME } from "./images";

export const PAGE_SIZE = 20;

export type BoardListItem = {
  id: string;
  board: BoardKey;
  team: string | null;
  title: string;
  authorName: string;
  pinned: boolean;
  isPrivate: boolean;
  viewCount: number;
  createdAt: string;
  comments: number;
  files: number;
  read: boolean;
};
export type BoardFile = { id: string; name: string; path: string; size: number };
export type BoardComment = { id: string; authorId: string | null; authorName: string; authorTeam: string | null; body: string; createdAt: string };
export type BoardPost = {
  id: string;
  board: BoardKey;
  team: string | null;
  title: string;
  content: string;
  authorId: string | null;
  authorName: string;
  authorTeam: string | null;
  pinned: boolean;
  isPrivate: boolean;
  viewCount: number;
  createdAt: string;
  updatedAt: string | null;
  files: BoardFile[];
};
export type Viewer = { id: string; role: string | null; team: string | null };

const LIST_COLUMNS =
  "id, board, team, title, author_name, pinned, is_private, view_count, created_at, board_comments(count), board_attachments(name), board_reads(user_id)";

type ListRow = {
  id: string;
  board: BoardKey;
  team: string | null;
  title: string;
  author_name: string;
  pinned: boolean;
  is_private: boolean;
  view_count: number;
  created_at: string;
  board_comments: { count: number }[];
  board_attachments: { name: string }[];
  board_reads: { user_id: string }[]; // 조회 정책상 본인 기록만 온다
};

const toItem = (r: ListRow): BoardListItem => ({
  id: r.id,
  board: r.board,
  team: r.team,
  title: r.title,
  authorName: r.author_name,
  pinned: r.pinned,
  isPrivate: r.is_private,
  viewCount: r.view_count,
  createdAt: r.created_at,
  comments: r.board_comments[0]?.count ?? 0,
  files: r.board_attachments.filter((f) => f.name !== INLINE_IMAGE_NAME).length,
  read: r.board_reads.length > 0,
});

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("role, team").eq("id", user.id).single();
  return data ? { id: user.id, role: data.role, team: data.team } : null;
}

// 볼 수 있는 글만 DB 정책이 돌려준다. 실패하면 null.
export async function getBoardPage(
  board: BoardKey,
  { query = "", page = 1 }: { query?: string; page?: number },
): Promise<{ items: BoardListItem[]; total: number } | null> {
  const supabase = await createClient();
  let request = supabase.from("board_posts").select(LIST_COLUMNS, { count: "exact" }).eq("board", board);
  if (query) request = request.ilike("title", `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const from = (page - 1) * PAGE_SIZE;
  const { data, count, error, status } = await request
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + PAGE_SIZE - 1);
  if (status === 416) return { items: [], total: count ?? 0 }; // 마지막 쪽을 넘긴 주소
  if (error) {
    console.error("getBoardPage", error.message);
    return null;
  }
  return { items: (data as unknown as ListRow[]).map(toItem), total: count ?? 0 };
}

export async function getRecentPosts(boards: BoardKey[], limit: number): Promise<BoardListItem[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("board_posts")
    .select(LIST_COLUMNS)
    .in("board", boards)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("getRecentPosts", error.message);
    return null;
  }
  return (data as unknown as ListRow[]).map(toItem);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function getPost(id: string): Promise<BoardPost | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("board_posts")
    .select(
      "id, board, team, title, content, author_id, author_name, author_team, pinned, is_private, view_count, created_at, updated_at, board_attachments(id, name, path, size)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`게시글 조회 실패: ${error.message}`);
  if (!data) return null;
  return {
    id: data.id,
    board: data.board as BoardKey,
    team: data.team,
    title: data.title,
    content: data.content,
    authorId: data.author_id,
    authorName: data.author_name,
    authorTeam: data.author_team,
    pinned: data.pinned,
    isPrivate: data.is_private,
    viewCount: data.view_count,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    files: (data.board_attachments ?? []).filter((f) => f.name !== INLINE_IMAGE_NAME),
  };
}

export async function getComments(postId: string): Promise<BoardComment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("board_comments")
    .select("id, author_id, author_name, author_team, body, created_at")
    .eq("post_id", postId)
    .order("created_at")
    .limit(500);
  if (error) throw new Error(`댓글 조회 실패: ${error.message}`);
  return data.map((c) => ({
    id: c.id,
    authorId: c.author_id,
    authorName: c.author_name,
    authorTeam: c.author_team,
    body: c.body,
    createdAt: c.created_at,
  }));
}
