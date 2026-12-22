"use server";

import { isMemoColor, type Memo, type MemoColor } from "@/lib/memo";
import { createClient } from "@/lib/supabase/server";
import { isViewingAs } from "@/lib/view-as-server";

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

export async function saveMemo(input: { id?: string; content: string; color: MemoColor }): Promise<Result<{ memo: Memo }>> {
  if (await isViewingAs()) return { ok: false, message: "다른 직원으로 보는 중에는 메모를 쓸 수 없습니다." };
  if (!isMemoColor(input.color) || !input.content) return { ok: false, message: "메모를 입력하세요." };
  if (input.content.length > 20000) return { ok: false, message: "메모가 너무 깁니다. 나눠서 저장해 주세요." };
  const supabase = await createClient();
  const values = { content: input.content, color: input.color };
  const query = input.id ? supabase.from("memos").update(values).eq("id", input.id) : supabase.from("memos").insert(values);
  const { data, error } = await query.select("id, content, color, updated_at").maybeSingle();
  if (error) {
    console.error("saveMemo", error.message);
    return { ok: false, message: "메모를 저장하지 못했습니다." };
  }
  if (!data) return { ok: false, message: "이미 삭제된 메모입니다. 내용을 복사해 새 메모로 저장해 주세요." };
  return { ok: true, memo: { id: data.id, content: data.content, color: data.color, updatedAt: data.updated_at } };
}

export async function deleteMemo(id: string): Promise<Result<object>> {
  if (await isViewingAs()) return { ok: false, message: "다른 직원으로 보는 중에는 메모를 지울 수 없습니다." };
  const supabase = await createClient();
  const { error } = await supabase.from("memos").delete().eq("id", id);
  return error ? { ok: false, message: "메모를 삭제하지 못했습니다." } : { ok: true };
}
