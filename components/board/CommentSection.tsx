"use client";

import { useState, useTransition } from "react";
import { addComment, deleteComment } from "@/app/actions/board";
import type { BoardComment } from "@/lib/board/queries";

export function CommentSection({
  postId,
  comments,
  viewerId,
  isAdmin,
}: {
  postId: string;
  comments: (BoardComment & { when: string })[];
  viewerId: string;
  isAdmin: boolean;
}) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // 저장에 성공하면 서버 액션이 이 화면을 다시 그려 목록이 갱신된다.
  const run = (action: () => Promise<{ ok: true } | { ok: false; message: string }>, done?: () => void) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (result.ok) done?.();
      else setError(result.message);
    });

  return (
    <section className="border-t border-mist pt-5">
      <h2 className="font-bold">댓글 {comments.length}</h2>
      <ul className="mt-2 divide-y divide-mist">
        {comments.map((c) => (
          <li key={c.id} className="py-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{c.authorName}</span>
              {c.authorTeam && <span className="text-xs text-muted">{c.authorTeam}</span>}
              <span className="text-xs tabular-nums text-muted">{c.when}</span>
              {(isAdmin || c.authorId === viewerId) && (
                <button
                  type="button"
                  disabled={pending}
                  className="ml-auto text-xs text-muted hover:text-crimsond"
                  onClick={() => window.confirm("이 댓글을 삭제할까요?") && run(() => deleteComment(c.id))}
                >
                  삭제
                </button>
              )}
            </div>
            <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{c.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addComment(postId, body),
            () => setBody(""),
          );
        }}
      >
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="댓글을 입력하세요"
          aria-label="댓글"
          className="min-w-0 flex-1 rounded-lg border border-[#ccd5da] px-3 py-2 text-sm"
        />
        <button type="submit" className="gw-btn gw-btn-main" disabled={pending || !body.trim()}>
          등록
        </button>
      </form>
      {error && (
        <p className="mt-2 text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
