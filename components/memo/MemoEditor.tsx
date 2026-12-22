"use client";

import { useEffect, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { saveMemo } from "@/app/actions/memos";
import { MEMO_COLORS, MEMO_MAX, type Memo, type MemoColor } from "@/lib/memo";

const ICON = {
  back: "M15 5l-7 7 7 7",
  text: "M3 18 7.5 6 12 18M4.5 14h6M20 12v6M20 15a2.7 3 0 1 1-5.4 0 2.7 3 0 0 1 5.4 0",
  check: "M4 6.5 5.5 8 8 5M4 13 5.5 14.5 8 11.5M4 19.5 5.5 21 8 18M12 7h8M12 13h8M12 19h8",
  color: "M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.5-1.9-.5-1.6.3-2.6 1.8-2.6h2.2c1.9 0 3-1.3 3-3.3 0-5.1-3.8-9.2-8.5-9.2ZM8 11.5v.01M10.5 7.8v.01M15 8.3v.01",
  ol: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15h2.5L4 19h2.5",
  ul: "M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01",
  close: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM9.5 9.5l5 5M14.5 9.5l-5 5",
};
const Svg = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export function MemoEditor({
  memo,
  onDirty,
  onBack,
  onSaved,
}: {
  memo: Memo | null;
  onDirty: (dirty: boolean) => void;
  onBack: () => void;
  onSaved: (memo: Memo) => void;
}) {
  const [color, setColor] = useState<MemoColor>(memo?.color ?? "yellow");
  const [bar, setBar] = useState<"main" | "text" | "color">("main");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, code: false, horizontalRule: false }), TaskList, TaskItem.configure({ nested: true })],
    content: memo?.content ?? "",
    immediatelyRender: false,
    autofocus: "end",
    onUpdate: () => setError(null),
    editorProps: { attributes: { class: "memo-rte", role: "textbox", "aria-label": "메모 내용", "aria-multiline": "true" } },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e && {
        html: e.getHTML(),
        length: e.getText({ blockSeparator: "" }).length,
        empty: !e.getText().trim(),
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        strike: e.isActive("strike"),
        ol: e.isActive("orderedList"),
        ul: e.isActive("bulletList"),
        task: e.isActive("taskList"),
      },
  });
  const dirty = Boolean(state && ((memo ? state.html !== memo.content : !state.empty) || (memo && color !== memo.color)));
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    if (!state || saving) return;
    if (state.empty) return setError("메모를 입력하세요.");
    if (state.length > MEMO_MAX) return setError(`메모는 ${MEMO_MAX.toLocaleString()}자까지 쓸 수 있습니다.`);
    setSaving(true);
    setError(null);
    const result = await saveMemo({ id: memo?.id, content: state.html, color }).catch(() => null);
    setSaving(false);
    if (result?.ok) onSaved(result.memo);
    else setError(result?.message ?? "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
  }

  const tool = (label: string, content: React.ReactNode, run: () => void, pressed?: boolean) => (
    <button key={label} type="button" className="doc-tool" title={label} aria-label={label} aria-pressed={pressed} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {content}
    </button>
  );
  const chain = () => editor!.chain().focus();

  return (
    <div className="px-4 pb-6">
      <div className="flex items-center gap-1 py-3">
        <button type="button" className="gw-iconbtn -ml-2 [&_svg]:h-5 [&_svg]:w-5" aria-label="메모 목록으로" onClick={onBack} disabled={saving}>
          <Svg path={ICON.back} />
        </button>
        <h3 className="flex-1 text-[15px] font-semibold">{memo ? "메모 수정" : "메모 작성"}</h3>
        <button type="button" className="gw-btn gw-btn-main !px-3 !py-1 !text-[13px]" onClick={save} disabled={saving || !editor}>
          {saving ? "저장 중" : "저장"}
        </button>
      </div>
      <div className="flex min-h-11 items-center gap-1 border-y border-mist" role="toolbar" aria-label="메모 서식">
        {bar === "main" && (
          <>
            {tool("글자 서식", <Svg path={ICON.text} />, () => setBar("text"))}
            {tool("체크리스트", <Svg path={ICON.check} />, () => chain().toggleTaskList().run(), state?.task)}
            {tool("메모 색", <Svg path={ICON.color} />, () => setBar("color"))}
          </>
        )}
        {bar !== "main" && tool("서식 닫기", <Svg path={ICON.close} />, () => setBar("main"))}
        {bar === "text" && (
          <>
            {tool("굵게", <b>B</b>, () => chain().toggleBold().run(), state?.bold)}
            {tool("기울임", <i className="font-serif">I</i>, () => chain().toggleItalic().run(), state?.italic)}
            {tool("취소선", <s>S</s>, () => chain().toggleStrike().run(), state?.strike)}
            {tool("번호 목록", <Svg path={ICON.ol} />, () => chain().toggleOrderedList().run(), state?.ol)}
            {tool("글머리 목록", <Svg path={ICON.ul} />, () => chain().toggleBulletList().run(), state?.ul)}
          </>
        )}
        {bar === "color" &&
          (Object.keys(MEMO_COLORS) as MemoColor[]).map((c) => (
            <button
              key={c}
              type="button"
              className={`mx-0.5 h-6 w-6 rounded-full border ${c === color ? "border-2 border-inktext" : "border-[#b9c3c9]"}`}
              style={{ background: MEMO_COLORS[c].value }}
              aria-label={MEMO_COLORS[c].label}
              aria-pressed={c === color}
              title={MEMO_COLORS[c].label}
              onClick={() => setColor(c)}
            />
          ))}
      </div>
      <div className="mt-3 rounded-xl border border-black/10 p-4 text-sm" style={{ background: MEMO_COLORS[color].value }}>
        <div className="relative">
          {state?.html === "<p></p>" && <p className="pointer-events-none absolute text-[#6b7075]">메모를 입력해주세요.</p>}
          <EditorContent editor={editor} />
        </div>
        <p className={`mt-3 text-xs tabular-nums ${(state?.length ?? 0) > MEMO_MAX ? "font-bold text-crimsond" : ""}`}>
          {(state?.length ?? 0).toLocaleString()} / {MEMO_MAX.toLocaleString()}자
        </p>
      </div>
      {error && (
        <p className="mt-2 text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
