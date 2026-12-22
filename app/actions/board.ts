"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { MAX_FILE_SIZE, MAX_FILES, isBoardKey, type BoardKey } from "@/lib/board/boards";
import { INLINE_IMAGE_NAME, inlineImagePaths } from "@/lib/board/images";

const BUCKET = "board-attachments";

type Fail = { ok: false; message: string };
export type NewFile = { path: string; name: string; size: number };

// 권한은 전부 DB 정책이 판정한다. 작성자·부서·조회수는 DB 트리거가 채우므로 여기서 보내지 않는다.

// 브라우저가 파일을 저장소로 직접 올릴 수 있는 일회용 주소를 만든다.
// (Vercel 서버 액션은 요청 크기가 약 4.5MB로 제한돼 있어 큰 파일이 서버를 거치면 실패한다)
export async function createBoardUpload(name: string, size: number): Promise<{ ok: true; path: string; token: string } | Fail> {
  if (!name || !(size > 0)) return { ok: false, message: "빈 파일은 올릴 수 없습니다." };
  if (size > MAX_FILE_SIZE) return { ok: false, message: "파일 크기는 20MB 이하만 가능합니다." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "로그인이 필요합니다." };

  const ext = /\.[A-Za-z0-9]{1,10}$/.exec(name)?.[0] ?? "";
  const path = `${user.id}/${crypto.randomUUID()}${ext}`;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: "파일 업로드를 준비하지 못했습니다." };
  return { ok: true, path, token: data.token };
}

export async function savePost(input: {
  id?: string;
  board: BoardKey;
  title: string;
  content: string;
  pinned: boolean;
  isPrivate: boolean;
  notify: boolean; // 새 글일 때만 쓴다
  newFiles: NewFile[];
  removedFileIds: string[];
}): Promise<{ ok: true; id: string; warning?: string } | Fail> {
  const title = input.title.trim();
  if (!isBoardKey(input.board)) return { ok: false, message: "게시판을 선택하세요." };
  if (!title) return { ok: false, message: "제목을 입력하세요." };
  if (title.length > 200) return { ok: false, message: "제목은 200자 이하로 입력하세요." };
  if (!input.content.replace(/<[^>]*>|&nbsp;|\s/g, "") && !/<table|<img|<hr/.test(input.content)) return { ok: false, message: "내용을 입력하세요." };
  if (input.content.length > 300000) return { ok: false, message: "내용이 너무 깁니다. 파일로 첨부해 주세요." };
  if (input.newFiles.length > MAX_FILES) return { ok: false, message: `첨부파일은 ${MAX_FILES}개까지 가능합니다.` };

  const supabase = await createClient();
  const values = { title, content: input.content, pinned: input.pinned, is_private: input.isPrivate };
  const { data, error } = input.id
    ? await supabase.from("board_posts").update(values).eq("id", input.id).select("id").maybeSingle()
    : await supabase.from("board_posts").insert({ board: input.board, notify: input.notify, ...values }).select("id").single();
  if (error?.code === "42501" || (!error && !data)) return { ok: false, message: "이 게시판에 글을 쓰거나 고칠 권한이 없습니다." };
  if (error || !data) {
    console.error("savePost", error?.message);
    return { ok: false, message: "저장 중 오류가 발생했습니다." };
  }

  const problems: string[] = [];
  if (input.removedFileIds.length > 0) {
    const { data: removed, error: removeError } = await supabase
      .from("board_attachments")
      .delete()
      .eq("post_id", data.id)
      .in("id", input.removedFileIds)
      .select("path");
    if (removeError) problems.push("첨부파일 삭제");
    else if (removed.length > 0) await supabase.storage.from(BUCKET).remove(removed.map((r) => r.path));
  }
  if (input.newFiles.length > 0) {
    const { error: fileError } = await supabase
      .from("board_attachments")
      .insert(input.newFiles.map((f) => ({ post_id: data.id, path: f.path, name: f.name.slice(-255), size: f.size })));
    if (fileError) problems.push("첨부파일 등록");
  }

  if (!(await syncInlineImages(supabase, data.id, input.content))) problems.push("본문 사진 등록");

  revalidatePath("/board", "layout");
  revalidatePath("/");
  return {
    ok: true,
    id: data.id,
    warning: problems.length > 0 ? `글은 저장됐지만 ${problems.join(", ")}에 실패했습니다. 글을 수정해 다시 시도해 주세요.` : undefined,
  };
}

// 본문 사진도 첨부로 등록해야 다른 직원이 볼 수 있다(저장소 조회 정책 기준). 본문에서 뺀 사진은 지운다.
async function syncInlineImages(supabase: Awaited<ReturnType<typeof createClient>>, postId: string, content: string): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const used = inlineImagePaths(content).filter((p) => p.startsWith(`${user?.id}/`)); // 남의 글에서 복사해 온 사진은 등록할 수 없다
  const { data: rows, error } = await supabase.from("board_attachments").select("path").eq("post_id", postId).eq("name", INLINE_IMAGE_NAME);
  if (error) return false;
  const known = new Set(rows.map((r) => r.path as string));
  const added = used.filter((p) => !known.has(p));
  const unused = [...known].filter((p) => !used.includes(p));
  if (added.length > 0) {
    const { error: addError } = await supabase
      .from("board_attachments")
      .insert(added.map((path) => ({ post_id: postId, path, name: INLINE_IMAGE_NAME, size: 0 })));
    if (addError) return false;
  }
  if (unused.length > 0) {
    await supabase.from("board_attachments").delete().eq("post_id", postId).in("path", unused);
    await supabase.storage.from(BUCKET).remove(unused);
  }
  return true;
}

export async function deletePost(id: string): Promise<{ ok: true } | Fail> {
  const supabase = await createClient();
  const { data: files } = await supabase.from("board_attachments").select("path").eq("post_id", id);
  const { data, error } = await supabase.from("board_posts").delete().eq("id", id).select("id");
  if (error || data.length === 0) return { ok: false, message: "글을 삭제하지 못했습니다. 본인 글이거나 관리자여야 합니다." };
  if (files && files.length > 0) await supabase.storage.from(BUCKET).remove(files.map((f) => f.path));
  revalidatePath("/board", "layout");
  revalidatePath("/");
  return { ok: true };
}

export async function getBoardFileUrl(fileId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data: file } = await supabase.from("board_attachments").select("path, name").eq("id", fileId).maybeSingle();
  if (!file) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, 60);
  // 라이브러리의 download 옵션은 이름을 두 번 인코딩해 한글 파일명이 깨진다(storage-js 2.111) — 직접 붙인다.
  return data ? `${data.signedUrl}&download=${encodeURIComponent(file.name)}` : null;
}

export async function markPostRead(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_board_post_read", { p_post_id: id });
  if (error) console.error("markPostRead", error.message);
}

export async function addComment(postId: string, body: string): Promise<{ ok: true } | Fail> {
  const text = body.trim();
  if (!text) return { ok: false, message: "댓글 내용을 입력하세요." };
  if (text.length > 2000) return { ok: false, message: "댓글은 2,000자 이하로 입력하세요." };
  const supabase = await createClient();
  const { error } = await supabase.from("board_comments").insert({ post_id: postId, body: text });
  if (error) return { ok: false, message: "댓글을 저장하지 못했습니다." };
  revalidatePath("/board", "layout");
  return { ok: true };
}

export async function deleteComment(id: string): Promise<{ ok: true } | Fail> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("board_comments").delete().eq("id", id).select("id");
  if (error || data.length === 0) return { ok: false, message: "댓글을 삭제하지 못했습니다." };
  revalidatePath("/board", "layout");
  return { ok: true };
}
