"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deletePost, getBoardFileUrl, markPostRead } from "@/app/actions/board";
import { formatSize, type BoardKey } from "@/lib/board/boards";

// 링크 미리 불러오기로 조회수가 오르지 않도록, 화면이 실제로 열린 뒤에만 기록한다.
export function MarkRead({ postId }: { postId: string }) {
  useEffect(() => {
    void markPostRead(postId);
  }, [postId]);
  return null;
}

export function PostActions({ postId, board, canEdit, canDelete }: { postId: string; board: BoardKey; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!canEdit && !canDelete) return null;
  return (
    <span className="ml-auto flex items-center gap-2">
      {error && <span className="text-crimsond">{error}</span>}
      {canEdit && (
        <Link href={`/board/write?id=${postId}`} className="gw-btn">
          수정
        </Link>
      )}
      {canDelete && (
        <button
          type="button"
          className="gw-btn text-crimsond"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("이 글을 삭제할까요? 댓글과 첨부파일도 함께 삭제되며 되돌릴 수 없습니다.")) return;
            start(async () => {
              const result = await deletePost(postId);
              if (result.ok) router.push(`/board/${board}`);
              else setError(result.message);
            });
          }}
        >
          {pending ? "삭제 중" : "삭제"}
        </button>
      )}
    </span>
  );
}

export function PostFiles({ files }: { files: { id: string; name: string; size: number }[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (files.length === 0) return null;
  async function download(id: string) {
    setBusy(id);
    setError(null);
    const url = await getBoardFileUrl(id).catch(() => null);
    setBusy(null);
    if (url) window.location.assign(url);
    else setError("파일을 내려받지 못했습니다. 다시 시도해 주세요.");
  }
  return (
    <div className="mt-4 rounded-lg bg-[#f4f6f7] px-4 py-3 text-sm">
      <p className="mb-1 font-semibold">첨부파일 {files.length}개</p>
      <ul>
        {files.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              disabled={busy === f.id}
              onClick={() => download(f.id)}
              className="max-w-full break-all py-1 text-left text-brine hover:underline disabled:text-muted"
            >
              {f.name} <span className="text-xs text-muted">({formatSize(f.size)})</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-1 text-crimsond">{error}</p>}
    </div>
  );
}
