"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createBoardUpload, savePost, type NewFile } from "@/app/actions/board";
import { RichTextEditor } from "@/components/worklog/RichTextEditor";
import { MAX_FILES, MAX_FILE_SIZE, formatSize, type BoardKey } from "@/lib/board/boards";
import type { BoardFile } from "@/lib/board/queries";
import { createClient } from "@/lib/supabase/client";

export function BoardEditor({
  boards,
  initialBoard,
  canPin,
  post,
}: {
  boards: { key: BoardKey; label: string }[];
  initialBoard: BoardKey;
  canPin: boolean;
  post: { id: string; title: string; content: string; pinned: boolean; files: BoardFile[] } | null;
}) {
  const router = useRouter();
  const [board, setBoard] = useState(initialBoard);
  const [title, setTitle] = useState(post?.title ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const [removed, setRemoved] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null); // 진행 중일 때 단추에 표시할 말
  const [error, setError] = useState<string | null>(null);
  const uploaded = useRef(new Map<File, NewFile>()); // 저장이 실패해 다시 누를 때 같은 파일을 또 올리지 않는다
  const saved = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const keptFiles = (post?.files ?? []).filter((f) => !removed.includes(f.id));
  const dirty = title !== (post?.title ?? "") || content !== (post?.content ?? "") || files.length > 0 || removed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    if (fileInput.current) fileInput.current.value = "";
    const bad = picked.find((f) => f.size > MAX_FILE_SIZE || f.size === 0);
    if (bad) return setError(bad.size === 0 ? `"${bad.name}"은 빈 파일입니다.` : `"${bad.name}"은 20MB를 넘어 올릴 수 없습니다.`);
    if (keptFiles.length + files.length + picked.length > MAX_FILES) return setError(`첨부파일은 ${MAX_FILES}개까지 가능합니다.`);
    setError(null);
    setFiles((prev) => [...prev, ...picked]);
  }

  async function upload(): Promise<NewFile[]> {
    const storage = createClient().storage.from("board-attachments");
    for (const [i, file] of files.entries()) {
      if (uploaded.current.has(file)) continue;
      setStatus(`파일 올리는 중 ${i + 1}/${files.length}`);
      const target = await createBoardUpload(file.name, file.size);
      if (!target.ok) throw new Error(target.message);
      const { error: uploadError } = await storage.uploadToSignedUrl(target.path, target.token, file);
      if (uploadError) throw new Error(`"${file.name}"을 올리지 못했습니다. 다시 시도해 주세요.`);
      uploaded.current.set(file, { path: target.path, name: file.name, size: file.size });
    }
    return files.map((f) => uploaded.current.get(f)!);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status) return;
    setError(null);
    if (!title.trim()) return setError("제목을 입력하세요.");
    setStatus("저장 중");
    try {
      const newFiles = await upload();
      setStatus("저장 중");
      const result = await savePost({ id: post?.id, board, title, content, pinned, newFiles, removedFileIds: removed });
      if (!result.ok) throw new Error(result.message);
      saved.current = true;
      if (result.warning) window.alert(result.warning);
      router.push(`/board/${board}/${result.id}`);
    } catch (err) {
      setError(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      setStatus(null);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          게시판
          <select className="gw-input bg-white" value={board} disabled={Boolean(post)} onChange={(e) => setBoard(e.target.value as BoardKey)}>
            {boards.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        {canPin && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-brine" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
            목록 맨 위에 고정
          </label>
        )}
      </div>
      <input
        type="text"
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="제목을 입력하세요"
        aria-label="제목"
        className="gw-input !h-11 w-full !text-base"
      />
      <RichTextEditor value={content} onChange={setContent} />
      <div>
        <div className="flex items-center gap-3 text-sm">
          <button type="button" className="gw-btn" onClick={() => fileInput.current?.click()} disabled={Boolean(status)}>
            파일 첨부
          </button>
          <span className="text-muted">파일당 20MB, {MAX_FILES}개까지</span>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        </div>
        {(keptFiles.length > 0 || files.length > 0) && (
          <ul className="mt-3 divide-y divide-mist rounded-lg border border-mist text-sm">
            {[
              ...keptFiles.map((f) => ({ key: f.id, name: f.name, size: f.size, remove: () => setRemoved((r) => [...r, f.id]) })),
              ...files.map((f, i) => ({ key: `new-${i}-${f.name}`, name: f.name, size: f.size, remove: () => setFiles((p) => p.filter((x) => x !== f)) })),
            ].map((f) => (
              <li key={f.key} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="shrink-0 text-xs text-muted">{formatSize(f.size)}</span>
                <button type="button" className="shrink-0 text-xs text-muted hover:text-crimsond" onClick={f.remove} disabled={Boolean(status)} aria-label={`${f.name} 빼기`}>
                  빼기
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && (
        <p className="text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-mist pt-4">
        <button type="button" className="gw-btn" onClick={() => (!dirty || window.confirm("작성한 내용이 사라집니다. 나갈까요?")) && router.back()}>
          취소
        </button>
        <button type="submit" className="gw-btn gw-btn-main" disabled={Boolean(status)}>
          {status ?? (post ? "수정 완료" : "등록")}
        </button>
      </div>
    </form>
  );
}
