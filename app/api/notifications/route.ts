import { createClient } from "@/lib/supabase/server";

export type NotificationItem = { id: string; kind: "post" | "comment"; actor: string; title: string; href: string; createdAt: string; read: boolean };
type Row = { id: string; kind: "post" | "comment"; actor_name: string; created_at: string; read_at: string | null; board_posts: { id: string; board: string; title: string } };

// 내 알림. 글을 함께 조회하므로(inner), 그 사이 비공개로 바뀌었거나 볼 수 없게 된 글의 알림은 나오지 않는다.
export async function GET() {
  const supabase = await createClient();
  const [list, unread] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, kind, actor_name, created_at, read_at, board_posts!inner(id, board, title)")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("notifications").select("id, board_posts!inner(id)", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error || unread.error) return Response.json({ error: true }, { status: 503 });
  const items: NotificationItem[] = (list.data as unknown as Row[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    actor: r.actor_name,
    title: r.board_posts.title,
    href: `/board/${r.board_posts.board}/${r.board_posts.id}`,
    createdAt: r.created_at,
    read: r.read_at !== null,
  }));
  return Response.json({ items, unread: unread.count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
