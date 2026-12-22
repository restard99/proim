import { createClient } from "@/lib/supabase/server";
import { isViewingAs } from "@/lib/view-as-server";

type Kind = "post" | "comment" | "event" | "event_change";
export type NotificationItem = { id: string; kind: Kind; actor: string; title: string; href: string; createdAt: string; read: boolean };
type Row = {
  id: string;
  kind: Kind;
  actor_name: string;
  created_at: string;
  read_at: string | null;
  board_posts: { id: string; board: string; title: string } | null;
  calendar_events: { id: string; title: string } | null;
};

// 그 사이 비공개로 바뀌었거나 볼 수 없게 된 글·일정의 알림은 빼고 돌려준다.
const VISIBLE = "board_posts.not.is.null,calendar_events.not.is.null";

export async function GET() {
  const supabase = await createClient();
  let listQuery = supabase
    .from("notifications")
    .select("id, kind, actor_name, created_at, read_at, board_posts(id, board, title), calendar_events(id, title)")
    .or(VISIBLE);
  let unreadQuery = supabase.from("notifications").select("id, board_posts(id), calendar_events(id)", { count: "exact", head: true }).or(VISIBLE).is("read_at", null);
  // 관리자가 다른 직원으로 보는 중이면 그 직원의 개인 일정 알림을 감춘다.
  if (await isViewingAs()) {
    listQuery = listQuery.neq("calendar_events.scope", "personal");
    unreadQuery = unreadQuery.neq("calendar_events.scope", "personal");
  }
  const [list, unread] = await Promise.all([listQuery.order("created_at", { ascending: false }).limit(20), unreadQuery]);
  if (list.error || unread.error) return Response.json({ error: true }, { status: 503 });
  const items: NotificationItem[] = (list.data as unknown as Row[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    actor: r.actor_name,
    title: (r.board_posts ?? r.calendar_events)!.title,
    href: r.board_posts ? `/board/${r.board_posts.board}/${r.board_posts.id}` : `/schedule/event/${r.calendar_events!.id}`,
    createdAt: r.created_at,
    read: r.read_at !== null,
  }));
  return Response.json({ items, unread: unread.count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
