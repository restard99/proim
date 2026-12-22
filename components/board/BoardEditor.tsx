"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { createBoardUpload, savePost, type NewFile } from "@/app/actions/board";
import { DocumentEditor } from "@/components/editor/DocumentEditor";
import { MAX_FILES, MAX_FILE_SIZE, formatSize, type BoardKey } from "@/lib/board/boards";
import { loadDrafts, storeDrafts, type Draft } from "@/lib/board/drafts";
import { IMAGE_ROUTE } from "@/lib/board/images";
import type { BoardFile } from "@/lib/board/queries";
import { shrinkImage } from "@/lib/board/shrink-image";
import { createClient } from "@/lib/supabase/client";

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const isKorean = (err: unknown): err is Error => err instanceof Error && /[가-힣]/.test(err.message);

async function uploadToStorage(file: File, name: string): Promise<string> {
  const target = await createBoardUpload(name, file.size);
  if (!target.ok) throw new Error(target.message);
  const { error } = await createClient().storage.from("board-attachments").uploadToSignedUrl(target.path, target.token, file, { contentType: file.type || undefined });
  if (error) throw new Error(`"${file.name}"을 올리지 못했습니다. 다시 시도해 주세요.`);
  return target.path;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-1.5 py-2 sm:grid-cols-[110px_minmax(0,1fr)]">
      <div className="text-sm font-medium sm:pt-2">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const noSubscribe = () => () => {};

export function BoardEditor({
  userId,
  boards,
  initialBoard,
  canPin,
  post,
}: {
  userId: string;
  boards: { key: BoardKey; label: string; group: string }[];
  initialBoard: BoardKey;
  canPin: boolean;
  post: { id: string; title: string; content: string; pinned: boolean; isPrivate: boolean; files: BoardFile[] } | null;
}) {
  const router = useRouter();
  const [board, setBoard] = useState(initialBoard);
  const [title, setTitle] = useState(post?.title ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [pinned, setPinned] = useState(post?.pinned ?? false);
  const [isPrivate, setIsPrivate] = useState(post?.isPrivate ?? false);
  const [notify, setNotify] = useState(true);
  const [removed, setRemoved] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<string | null>(null); // 진행 중일 때 단추에 표시할 말
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [draftList, setDraftList] = useState<Draft[] | null>(null);
  const drafts = draftList ?? (mounted ? loadDrafts(userId) : []);
  const [showDrafts, setShowDrafts] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savedDraft, setSavedDraft] = useState<{ title: string; content: string } | null>(null);
  const uploaded = useRef(new Map<File, NewFile>()); // 저장이 실패해 다시 누를 때 같은 파일을 또 올리지 않는다
  const saved = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const keptFiles = (post?.files ?? []).filter((f) => !removed.includes(f.id));
  const base = savedDraft ?? { title: post?.title ?? "", content: post?.content ?? "" };
  const blank = (html: string) => (html === "<p></p>" ? "" : html);
  const dirty = title !== base.title || blank(content) !== blank(base.content) || files.length > 0 || removed.length > 0;
  const totalSize = [...keptFiles, ...files].reduce((sum, f) => sum + f.size, 0);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function addFiles(picked: File[]) {
    if (picked.length === 0) return;
    const bad = picked.find((f) => f.size > MAX_FILE_SIZE || f.size === 0);
    if (bad) return setError(bad.size === 0 ? `"${bad.name}"은 빈 파일이거나 폴더입니다.` : `"${bad.name}"은 20MB를 넘어 올릴 수 없습니다.`);
    if (keptFiles.length + files.length + picked.length > MAX_FILES) return setError(`첨부파일은 ${MAX_FILES}개까지 가능합니다.`);
    setError(null);
    setFiles((prev) => [...prev, ...picked]);
  }

  async function uploadImage(original: File): Promise<string> {
    if (!IMAGE_TYPES[original.type]) throw new Error("JPG, PNG, WebP, GIF 사진만 넣을 수 있습니다.");
    const file = await shrinkImage(original);
    if (file.size > MAX_FILE_SIZE) throw new Error(`"${original.name}" 사진은 20MB를 넘어 올릴 수 없습니다.`);
    return IMAGE_ROUTE + (await uploadToStorage(file, `image.${IMAGE_TYPES[file.type]}`));
  }

  async function uploadFiles(): Promise<NewFile[]> {
    for (const [i, file] of files.entries()) {
      if (uploaded.current.has(file)) continue;
      setStatus(`파일 올리는 중 ${i + 1}/${files.length}`);
      uploaded.current.set(file, { path: await uploadToStorage(file, file.name), name: file.name, size: file.size });
    }
    return files.map((f) => uploaded.current.get(f)!);
  }

  function changeDrafts(next: Draft[]): boolean {
    if (!storeDrafts(userId, next)) return false;
    setDraftList(loadDrafts(userId));
    return true;
  }

  function saveDraft() {
    setError(null);
    if (!title.trim() && !blank(content)) return setError("임시저장할 내용이 없습니다.");
    const id = draftId ?? crypto.randomUUID();
    const draft: Draft = { id, board, title, content, savedAt: new Date().toISOString() };
    if (!changeDrafts([draft, ...loadDrafts(userId).filter((d) => d.id !== id)])) return setError("이 브라우저에 임시저장할 수 없습니다.");
    setDraftId(id);
    setSavedDraft({ title, content });
    setMessage(files.length > 0 ? "임시저장했습니다. 첨부파일은 저장되지 않으니 등록할 때 다시 넣어주세요." : "임시저장했습니다. 이 컴퓨터의 이 브라우저에서만 불러올 수 있습니다.");
  }

  function openDraft(d: Draft) {
    if (dirty && !window.confirm("지금 쓰던 내용 대신 임시저장한 글을 불러올까요?")) return;
    if (boards.some((b) => b.key === d.board)) setBoard(d.board);
    setTitle(d.title);
    setContent(d.content);
    setDraftId(d.id);
    setSavedDraft({ title: d.title, content: d.content });
    setShowDrafts(false);
    setMessage(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status) return;
    setError(null);
    setMessage(null);
    if (!title.trim()) return setError("제목을 입력하세요.");
    setStatus("저장 중");
    try {
      const newFiles = await uploadFiles();
      setStatus("저장 중");
      const result = await savePost({ id: post?.id, board, title, content, pinned, isPrivate, notify, newFiles, removedFileIds: removed });
      if (!result.ok) throw new Error(result.message);
      saved.current = true;
      if (draftId) changeDrafts(loadDrafts(userId).filter((d) => d.id !== draftId));
      if (result.warning) window.alert(result.warning);
      router.push(`/board/${board}/${result.id}`);
    } catch (err) {
      setError(isKorean(err) ? err.message : "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      setStatus(null);
    }
  }

  const groups = [...new Set(boards.map((b) => b.group))];
  const group = boards.find((b) => b.key === board)?.group ?? groups[0];

  return (
    <form onSubmit={submit} className="mt-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-mist pb-3">
        <span className="mr-1 text-sm font-bold text-muted">To.</span>
        <select className="gw-input min-w-40 bg-white" aria-label="게시판 종류" value={group} disabled={Boolean(post)} onChange={(e) => setBoard(boards.find((b) => b.group === e.target.value)!.key)}>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select className="gw-input min-w-40 bg-white" aria-label="게시판" value={board} disabled={Boolean(post)} onChange={(e) => setBoard(e.target.value as BoardKey)}>
          {boards
            .filter((b) => b.group === group)
            .map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
        </select>
      </div>

      <div className="pt-2">
        <Row label="제목">
          <input type="text" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label="제목" className="gw-input w-full" />
        </Row>
        <Row label="파일 첨부">
          <div
            className={`rounded-lg border border-dashed text-sm ${dragging ? "border-brine bg-[#e3f1f4]" : "border-[#b9c3c9]"}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!status) addFiles([...e.dataTransfer.files]);
            }}
          >
            <p className="px-3 py-4 text-center text-muted">
              이곳에 파일을 끌어다 놓으세요. 또는{" "}
              <button type="button" className="font-semibold text-inktext underline underline-offset-2" onClick={() => fileInput.current?.click()} disabled={Boolean(status)}>
                파일 선택
              </button>{" "}
              <span className="tabular-nums">({totalSize > 0 ? formatSize(totalSize) : "0MB"})</span>
              <span className="mt-0.5 block text-xs">
                파일당 20MB, {MAX_FILES}개까지
              </span>
            </p>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              data-testid="attach"
              onChange={(e) => {
                addFiles([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
            {(keptFiles.length > 0 || files.length > 0) && (
              <ul className="divide-y divide-mist border-t border-mist">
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
        </Row>
      </div>

      <div className="relative mb-1.5 mt-2 flex justify-end text-sm">
        <button type="button" className="hover:text-brine" aria-expanded={showDrafts} onClick={() => setShowDrafts(!showDrafts)}>
          임시 저장된 글(<b>{drafts.length}</b>)
        </button>
        {showDrafts && (
          <div className="absolute right-0 top-7 z-20 w-80 max-w-full rounded-lg border border-mist bg-white p-1 shadow-lg">
            {drafts.length === 0 ? (
              <p className="px-3 py-4 text-center text-muted">임시저장한 글이 없습니다.</p>
            ) : (
              <ul className="max-h-72 overflow-y-auto">
                {drafts.map((d) => (
                  <li key={d.id} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-salt">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openDraft(d)}>
                      <span className="block truncate">{d.title || "제목 없음"}</span>
                      <span className="text-xs text-muted">{new Date(d.savedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}</span>
                    </button>
                    <button type="button" className="shrink-0 text-xs text-muted hover:text-crimsond" aria-label={`${d.title || "제목 없음"} 임시저장 삭제`} onClick={() => changeDrafts(drafts.filter((x) => x.id !== d.id))}>
                      삭제
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <DocumentEditor value={content} onChange={setContent} uploadImage={uploadImage} />

      <div className="mt-3">
        <Row label="공개 설정">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm sm:pt-2" role="radiogroup" aria-label="공개 설정">
            <label className="flex items-center gap-2">
              <input type="radio" name="visibility" className="accent-brine" checked={!isPrivate} onChange={() => setIsPrivate(false)} />
              공개
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="visibility" className="accent-brine" checked={isPrivate} onChange={() => setIsPrivate(true)} />
              비공개
            </label>
            {isPrivate && <span className="text-muted">작성자와 관리자만 볼 수 있습니다.</span>}
          </div>
        </Row>
        {canPin && (
          <Row label="공지로 등록">
            <label className="flex w-fit items-center gap-2 text-sm sm:pt-2">
              <input type="checkbox" className="accent-brine" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
              목록 맨 위에 고정
            </label>
          </Row>
        )}
        {!post && (
          <Row label="알림">
            <label className={`flex w-fit items-center gap-2 text-sm sm:pt-2 ${isPrivate ? "text-muted" : ""}`}>
              <input type="checkbox" className="accent-brine" checked={notify && !isPrivate} disabled={isPrivate} onChange={(e) => setNotify(e.target.checked)} />
              {isPrivate ? "비공개 글은 알림을 보내지 않습니다" : "볼 수 있는 직원에게 그룹웨어 알림 보내기"}
            </label>
          </Row>
        )}
      </div>

      {error && (
        <p className="mt-3 text-center text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
      {message && !error && (
        <p className="mt-3 text-center text-sm text-brine" role="status">
          {message}
        </p>
      )}
      <div className="mt-5 flex justify-center gap-2">
        <button type="submit" className="gw-btn gw-btn-main !px-6" disabled={Boolean(status)}>
          {status ?? (post ? "수정 완료" : "등록")}
        </button>
        {!post && (
          <button type="button" className="gw-btn" onClick={saveDraft} disabled={Boolean(status)}>
            임시저장
          </button>
        )}
        <button type="button" className="gw-btn" disabled={Boolean(status)} onClick={() => (!dirty || window.confirm("작성한 내용이 사라집니다. 나갈까요?")) && router.back()}>
          취소
        </button>
      </div>
    </form>
  );
}
