import type { Memo } from "@/lib/memo";
import { createClient } from "@/lib/supabase/server";
import { isViewingAs } from "@/lib/view-as-server";

const LIMIT = 1000;

// 내 메모 전체. 조회 정책이 본인 메모만 돌려준다.
export async function GET() {
  if (await isViewingAs()) return Response.json({ error: true }, { status: 403 });
  const supabase = await createClient();
  const { data, error } = await supabase.from("memos").select("id, content, color, updated_at").order("updated_at", { ascending: false }).limit(LIMIT);
  if (error) return Response.json({ error: true }, { status: 503 });
  const memos: Memo[] = data.map((m) => ({ id: m.id, content: m.content, color: m.color, updatedAt: m.updated_at }));
  return Response.json(memos, { headers: { "Cache-Control": "no-store" } });
}
