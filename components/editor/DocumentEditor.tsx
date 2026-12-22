"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { FONTS, documentExtensions } from "./extensions";

const SIZES = ["8pt", "9pt", "10pt", "11pt", "12pt", "14pt", "16pt", "18pt", "20pt", "24pt", "28pt", "36pt"];
const LINES = ["1.0", "1.2", "1.5", "1.8", "2.0", "2.5", "3.0"];
const COLORS = [
  "#000000", "#444444", "#777777", "#aaaaaa", "#dddddd", "#ffffff",
  "#c00000", "#e8590c", "#f2b705", "#2b8a3e", "#0b7285", "#1864ab",
  "#ffc9c9", "#ffe8cc", "#fff3bf", "#d3f9d8", "#c5f6fa", "#d0ebff",
  "#5f3dc4", "#a61e4d", "#846358", "#e5dbff", "#fcc2d7", "#eee3da",
];
const SYMBOLS = [..."※★☆●○◎◆◇■□▲△▼▽▶▷◀◁→←↑↓↔⇒⇔·…‥「」『』【】《》〈〉①②③④⑤⑥⑦⑧⑨⑩㈜㉠㉡㉢℃㎡㎥㎏㎜㎝㎞℡№±×÷≠≤≥∞√∑￦＄€￥％‰"];
const EMOJI = ["😀", "😄", "😊", "🙂", "😉", "😍", "🤔", "😅", "😂", "😢", "😭", "😡", "👍", "👎", "👏", "🙏", "💪", "🙌", "👌", "✋", "🎉", "🎂", "🎁", "🌸", "☀️", "🌧️", "❄️", "🔥", "⭐", "❤️", "✅", "❌", "⚠️", "❗", "❓", "📌", "📎", "📅", "📞", "📢", "📦", "🚚", "🏭", "🧂"];

const I = {
  doc: "M6 3h8l4 4v14H6V3ZM14 3v4h4",
  undo: "M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3",
  redo: "M16 5l4 4-4 4M20 9h-9a6 6 0 0 0 0 12h3",
  copy: "M9 9h11v11H9V9ZM15 9V4H4v11h5",
  cut: "M7 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM17 15.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM8.5 16 16 4M15.5 16 8 4",
  paste: "M7 5H5v16h14V5h-2M9 3h6v4H9V3ZM9 12h6M9 16h4",
  all: "M4 4h3M10.5 4h3M17 4h3v3M20 10.5v3M20 17v3h-3M13.5 20h-3M7 20H4v-3M4 13.5v-3M4 7V4M8 9h8M8 12h8M8 15h5",
  replace: "M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3",
  symbol: "M5 20h4v-3a7 7 0 1 1 6 0v3h4",
  line: "M4 12h16",
  date: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4l3 2",
  emoji: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM9 10v.5M15 10v.5M8.5 14c1.5 2.5 5.5 2.5 7 0",
  table: "M4 5h16v14H4V5ZM4 10h16M4 14.5h16M10 5v14M15 5v14",
  rowAdd: "M4 4h16v7H4V4ZM12 4v7M12 15v6M9 18h6",
  rowDel: "M4 4h16v7H4V4ZM12 4v7M9.5 15.5l5 5M14.5 15.5l-5 5",
  colAdd: "M4 4h7v16H4V4ZM4 12h7M18 9v6M15 12h6",
  colDel: "M4 4h7v16H4V4ZM4 12h7M15.5 9.5l5 5M20.5 9.5l-5 5",
  tableDel: "M4 5h16v14H4V5ZM9 9.5l6 5M15 9.5l-6 5",
  merge: "M4 5h16v14H4V5ZM7 12h3.5M9 10l2 2-2 2M17 12h-3.5M15 10l-2 2 2 2",
  split: "M4 5h16v14H4V5ZM12 5v14M9.5 12H6.5M8 10.5 6.5 12 8 13.5M14.5 12h3M16 10.5l1.5 1.5-1.5 1.5",
  even: "M4 5h16v14H4V5ZM9.300 5v14M14.700 5v14",
  fill: "M5 12l7-7 7 7-7 7-7-7ZM5 12h14M20 16c1 1.5 1.5 2.300 1.5 3a1.5 1.5 0 0 1-3 0c0-.7.5-1.5 1.5-3",
  image: "M4 5h16v14H4V5ZM8.5 8.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM4 17l5-4 3 2 4-5 4 5",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14",
  clear: "M6 5h12M12 5l-2 10M4 20h9M15 15l5 5M20 15l-5 5",
  left: "M4 6h16M4 10h10M4 14h16M4 18h10",
  center: "M4 6h16M7 10h10M4 14h16M7 18h10",
  right: "M4 6h16M10 10h10M4 14h16M10 18h10",
  justify: "M4 6h16M4 10h16M4 14h16M4 18h16",
  ol: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 15h2.5L4 19h2.5",
  ul: "M10 6h10M10 12h10M10 18h10M5 6h.01M5 12h.01M5 18h.01",
  indent: "M4 5h16M11 10h9M11 14h9M4 19h16M4 9.5l3 2.5-3 2.5",
  outdent: "M4 5h16M11 10h9M11 14h9M4 19h16M7 9.5 4 12l3 2.5",
};

const keepSelection = (e: React.MouseEvent) => e.preventDefault();

function Tool({
  label,
  icon,
  text,
  onClick,
  active,
  disabled,
}: {
  label: string;
  icon?: string;
  text?: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="doc-tool"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={keepSelection}
      onClick={onClick}
    >
      {icon ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={icon} />
        </svg>
      ) : (
        text
      )}
    </button>
  );
}

// 누르면 아래로 펼쳐지는 도구. children은 닫는 함수를 받는다.
function Popup({
  label,
  icon,
  text,
  disabled,
  children,
}: {
  label: string;
  icon?: string;
  text?: React.ReactNode;
  disabled?: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as globalThis.Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <Tool
        label={label}
        icon={icon}
        text={text}
        disabled={disabled}
        active={open}
        onClick={() => {
          setAlignRight((box.current?.getBoundingClientRect().left ?? 0) > window.innerWidth - 290);
          setOpen(!open);
        }}
      />
      {open && (
        <div className={`doc-popup ${alignRight ? "right-0" : "left-0"}`} role="dialog" aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function Palette({ onPick, clearLabel }: { onPick: (color: string | null) => void; clearLabel: string }) {
  return (
    <div className="w-44">
      <div className="grid grid-cols-6 gap-1">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className="h-6 rounded border border-black/15"
            style={{ background: c }}
            aria-label={`색 ${c}`}
            title={c}
            onMouseDown={keepSelection}
            onClick={() => onPick(c)}
          />
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <button type="button" className="hover:text-brine" onMouseDown={keepSelection} onClick={() => onPick(null)}>
          {clearLabel}
        </button>
        <label className="flex items-center gap-1">
          다른 색
          <input type="color" className="h-6 w-7" onChange={(e) => onPick(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

function CharGrid({ chars, onPick }: { chars: string[]; onPick: (c: string) => void }) {
  return (
    <div className="grid max-h-56 w-64 grid-cols-9 overflow-y-auto">
      {chars.map((c) => (
        <button key={c} type="button" className="h-7 rounded text-base hover:bg-[#e3f1f4]" aria-label={c} onMouseDown={keepSelection} onClick={() => onPick(c)}>
          {c}
        </button>
      ))}
    </div>
  );
}

function TableGrid({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [size, setSize] = useState({ r: 0, c: 0 });
  return (
    <div className="w-[184px]">
      <div className="grid grid-cols-8 gap-0.5" onMouseLeave={() => setSize({ r: 0, c: 0 })}>
        {Array.from({ length: 64 }, (_, i) => {
          const r = Math.floor(i / 8) + 1;
          const c = (i % 8) + 1;
          return (
            <button
              key={i}
              type="button"
              aria-label={`${r}줄 ${c}칸 표`}
              className={`h-[21px] border ${r <= size.r && c <= size.c ? "border-brine bg-[#c9e6eb]" : "border-[#ccd5da]"}`}
              onMouseEnter={() => setSize({ r, c })}
              onFocus={() => setSize({ r, c })}
              onMouseDown={keepSelection}
              onClick={() => onPick(r, c)}
            />
          );
        })}
      </div>
      <p className="mt-1.5 text-center text-xs text-muted">{size.r ? `${size.r}줄 × ${size.c}칸` : "크기를 고르세요"}</p>
    </div>
  );
}

function ReplaceForm({ editor }: { editor: Editor }) {
  const [find, setFind] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState("");
  function replaceAll() {
    if (!find) return;
    const hits: { from: number; to: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      for (let i = node.text.indexOf(find); i >= 0; i = node.text.indexOf(find, i + find.length)) hits.push({ from: pos + i, to: pos + i + find.length });
    });
    const tr = editor.state.tr;
    for (const h of hits.reverse()) tr.insertText(to, h.from, h.to);
    if (hits.length > 0) editor.view.dispatch(tr);
    setResult(hits.length > 0 ? `${hits.length}곳을 바꿨습니다.` : "찾는 말이 없습니다.");
  }
  return (
    <div className="w-60 space-y-2 text-sm">
      <input className="gw-input w-full" placeholder="찾을 말" aria-label="찾을 말" value={find} onChange={(e) => setFind(e.target.value)} />
      <input className="gw-input w-full" placeholder="바꿀 말" aria-label="바꿀 말" value={to} onChange={(e) => setTo(e.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted" role="status">
          {result}
        </span>
        <button type="button" className="gw-btn" onClick={replaceAll} disabled={!find}>
          모두 바꾸기
        </button>
      </div>
    </div>
  );
}

function Pick({ label, value, options, onChange, width }: { label: string; value: string; options: { label: string; value: string }[]; onChange: (v: string) => void; width: string }) {
  return (
    <select className={`doc-select ${width}`} aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

const Bar = () => <span className="mx-1 h-5 w-px self-center bg-[#d5dde1]" aria-hidden="true" />;

function Toolbar({ editor, onImages, onNotice }: { editor: Editor; onImages: (files: File[]) => void; onNotice: (m: string | null) => void }) {
  const imageInput = useRef<HTMLInputElement>(null);
  const run = () => editor.chain().focus();
  const style = editor.getAttributes("textStyle") as { fontFamily?: string; fontSize?: string };
  const block = editor.isActive("heading") ? editor.getAttributes("heading") : editor.getAttributes("paragraph");
  const inTable = editor.isActive("table");
  const inList = editor.isActive("listItem");
  const setStyle = (attrs: Record<string, string | null>) => run().setMark("textStyle", attrs).removeEmptyTextStyle().run();
  const setBlock = (attrs: Record<string, string | number | null>) => run().updateAttributes("paragraph", attrs).updateAttributes("heading", attrs).run();
  const insert = (text: string) => run().insertContent({ type: "text", text }).run();
  const now = () => {
    const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", ...o }).format(new Date());
    return [
      f({ year: "numeric", month: "long", day: "numeric", weekday: "short" }),
      f({ year: "numeric", month: "2-digit", day: "2-digit" }),
      f({ year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      f({ hour: "2-digit", minute: "2-digit" }),
    ];
  };
  const toggleScript = (name: "subscript" | "superscript") => run().toggleMark(name).run();

  async function paste() {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const image = item.types.find((t) => t.startsWith("image/"));
        if (item.types.includes("text/html")) editor.view.pasteHTML(await (await item.getType("text/html")).text());
        else if (image) onImages([new File([await item.getType(image)], "붙여넣은 사진.png", { type: image })]);
        else if (item.types.includes("text/plain")) editor.view.pasteText(await (await item.getType("text/plain")).text());
      }
      editor.commands.focus();
    } catch {
      onNotice("브라우저가 붙여넣기 단추를 막았습니다. Ctrl+V를 눌러 붙여넣으세요.");
    }
  }
  const nativeCopy = (cmd: "copy" | "cut") => {
    editor.commands.focus();
    document.execCommand(cmd);
  };
  const noSelection = editor.state.selection.empty;
  const color = (c: string | null) => (c ? run().setColor(c).run() : run().unsetColor().run());

  return (
    <div className="border-b border-[#ccd5da] bg-[#fafbfc]" role="toolbar" aria-label="편집 도구">
      <div className="doc-row border-b border-[#e3e8eb]">
        <Tool label="새 문서" icon={I.doc} onClick={() => (editor.isEmpty || window.confirm("본문을 모두 지울까요?")) && run().clearContent(true).run()} />
        <Bar />
        <Tool label="되돌리기 (Ctrl+Z)" icon={I.undo} disabled={!editor.can().undo()} onClick={() => run().undo().run()} />
        <Tool label="다시 실행 (Ctrl+Y)" icon={I.redo} disabled={!editor.can().redo()} onClick={() => run().redo().run()} />
        <Bar />
        <Tool label="복사 (Ctrl+C)" icon={I.copy} disabled={noSelection} onClick={() => nativeCopy("copy")} />
        <Tool label="잘라내기 (Ctrl+X)" icon={I.cut} disabled={noSelection} onClick={() => nativeCopy("cut")} />
        <Tool label="붙여넣기 (Ctrl+V)" icon={I.paste} onClick={paste} />
        <Bar />
        <Tool label="전체 선택" icon={I.all} onClick={() => run().selectAll().run()} />
        <Popup label="찾아 바꾸기" icon={I.replace}>
          {() => <ReplaceForm editor={editor} />}
        </Popup>
        <Bar />
        <Popup label="특수기호" icon={I.symbol}>
          {() => <CharGrid chars={SYMBOLS} onPick={insert} />}
        </Popup>
        <Tool label="수평선" icon={I.line} onClick={() => run().setHorizontalRule().run()} />
        <Popup label="날짜/시간 삽입" icon={I.date}>
          {(close) => (
            <div className="w-56 text-sm">
              {now().map((t) => (
                <button key={t} type="button" className="gw-sub w-full !pl-2 text-left" onMouseDown={keepSelection} onClick={() => (insert(t), close())}>
                  {t}
                </button>
              ))}
            </div>
          )}
        </Popup>
        <Popup label="이모티콘" icon={I.emoji}>
          {() => <CharGrid chars={EMOJI} onPick={insert} />}
        </Popup>
        <Bar />
        <Popup label="표 삽입" icon={I.table} disabled={inTable}>
          {(close) => <TableGrid onPick={(rows, cols) => (run().insertTable({ rows, cols, withHeaderRow: rows > 1 }).run(), close())} />}
        </Popup>
        <Tool label="아래에 줄 추가" icon={I.rowAdd} disabled={!inTable} onClick={() => run().addRowAfter().run()} />
        <Tool label="줄 삭제" icon={I.rowDel} disabled={!inTable} onClick={() => run().deleteRow().run()} />
        <Tool label="오른쪽에 칸 추가" icon={I.colAdd} disabled={!inTable} onClick={() => run().addColumnAfter().run()} />
        <Tool label="칸 삭제" icon={I.colDel} disabled={!inTable} onClick={() => run().deleteColumn().run()} />
        <Tool label="표 삭제" icon={I.tableDel} disabled={!inTable} onClick={() => run().deleteTable().run()} />
        <Tool label="셀 합치기 (여러 칸을 끌어서 선택)" icon={I.merge} disabled={!editor.can().mergeCells()} onClick={() => run().mergeCells().run()} />
        <Tool label="셀 나누기" icon={I.split} disabled={!editor.can().splitCell()} onClick={() => run().splitCell().run()} />
        <Tool
          label="칸 너비를 같게"
          icon={I.even}
          disabled={!inTable}
          onClick={() => {
            const { $from } = editor.state.selection;
            let depth = $from.depth;
            while (depth > 0 && $from.node(depth).type.name !== "table") depth--;
            const start = $from.start(depth);
            const tr = editor.state.tr;
            $from.node(depth).descendants((node, pos) => {
              if (node.type.name === "tableCell" || node.type.name === "tableHeader") tr.setNodeAttribute(start + pos, "colwidth", null);
            });
            editor.view.dispatch(tr);
          }}
        />
        <Popup label="셀 배경색" icon={I.fill} disabled={!inTable}>
          {(close) => <Palette clearLabel="배경색 없애기" onPick={(c) => (run().setCellAttribute("backgroundColor", c).run(), close())} />}
        </Popup>
        <Bar />
        <Tool label="사진 넣기" icon={I.image} onClick={() => imageInput.current?.click()} />
        <input
          ref={imageInput}
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,image/webp,image/gif"
          data-testid="inline-image"
          onChange={(e) => {
            onImages([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        {editor.isActive("image") && (
          <Pick
            label="사진 크기"
            width="w-[92px]"
            value={editor.getAttributes("image").width ?? ""}
            onChange={(v) => run().updateAttributes("image", { width: v || null }).run()}
            options={[{ label: "원본 크기", value: "" }, ...["25%", "50%", "75%", "100%"].map((v) => ({ label: `너비 ${v}`, value: v }))]}
          />
        )}
      </div>
      <div className="doc-row">
        <Pick
          label="서식"
          width="w-[88px]"
          value={editor.isActive("heading") ? String(editor.getAttributes("heading").level) : editor.isActive("blockquote") ? "quote" : ""}
          onChange={(v) => {
            if (v === "quote") return run().setParagraph().setBlockquote().run();
            const chain = run();
            if (editor.isActive("blockquote")) chain.unsetBlockquote();
            return v ? chain.setHeading({ level: Number(v) as 1 | 2 | 3 }).run() : chain.setParagraph().run();
          }}
          options={[
            { label: "본문", value: "" },
            { label: "제목 1", value: "1" },
            { label: "제목 2", value: "2" },
            { label: "제목 3", value: "3" },
            { label: "인용", value: "quote" },
          ]}
        />
        <Pick label="글꼴" width="w-[110px]" value={style.fontFamily ?? ""} onChange={(v) => setStyle({ fontFamily: v || null })} options={FONTS} />
        <Pick
          label="글자 크기"
          width="w-[74px]"
          value={style.fontSize ?? ""}
          onChange={(v) => setStyle({ fontSize: v || null })}
          options={[{ label: "크기", value: "" }, ...[...SIZES, ...(style.fontSize && !SIZES.includes(style.fontSize) ? [style.fontSize] : [])].map((v) => ({ label: v, value: v }))]}
        />
        <Pick
          label="줄 간격"
          width="w-[74px]"
          value={(block.lineHeight as string) ?? ""}
          onChange={(v) => setBlock({ lineHeight: v || null })}
          options={[{ label: "줄 간격", value: "" }, ...[...LINES, ...(block.lineHeight && !LINES.includes(block.lineHeight) ? [block.lineHeight as string] : [])].map((v) => ({ label: v, value: v }))]}
        />
        <Bar />
        <Tool label="굵게 (Ctrl+B)" text={<b>가</b>} active={editor.isActive("bold")} onClick={() => run().toggleBold().run()} />
        <Tool label="기울임 (Ctrl+I)" text={<i className="font-serif">가</i>} active={editor.isActive("italic")} onClick={() => run().toggleItalic().run()} />
        <Tool label="밑줄 (Ctrl+U)" text={<u>가</u>} active={editor.isActive("underline")} onClick={() => run().toggleUnderline().run()} />
        <Tool label="취소선" text={<s>가</s>} active={editor.isActive("strike")} onClick={() => run().toggleStrike().run()} />
        <Tool label="위 첨자" text={<span>x<sup>2</sup></span>} active={editor.isActive("superscript")} onClick={() => toggleScript("superscript")} />
        <Tool label="아래 첨자" text={<span>x<sub>2</sub></span>} active={editor.isActive("subscript")} onClick={() => toggleScript("subscript")} />
        <Tool label="서식 지우기" icon={I.clear} onClick={() => (run().unsetAllMarks().run(), setBlock({ lineHeight: null, indent: 0 }))} />
        <Bar />
        <Popup label="글자색" text={<span className="border-b-[3px] px-0.5 leading-4" style={{ borderColor: editor.getAttributes("textStyle").color ?? "#000" }}>가</span>}>
          {(close) => <Palette clearLabel="기본색" onPick={(c) => (color(c), close())} />}
        </Popup>
        <Popup label="글자 배경색" text={<span className="rounded-sm px-1 leading-5" style={{ background: editor.getAttributes("textStyle").backgroundColor ?? "#ffe066" }}>가</span>}>
          {(close) => <Palette clearLabel="배경색 없애기" onPick={(c) => (setStyle({ backgroundColor: c }), close())} />}
        </Popup>
        <Bar />
        <Tool label="번호 목록" icon={I.ol} active={editor.isActive("orderedList")} onClick={() => run().toggleOrderedList().run()} />
        <Tool label="글머리 기호" icon={I.ul} active={editor.isActive("bulletList")} onClick={() => run().toggleBulletList().run()} />
        <Bar />
        {(["left", "center", "right", "justify"] as const).map((a, i) => (
          <Tool key={a} label={["왼쪽 정렬", "가운데 정렬", "오른쪽 정렬", "양쪽 정렬"][i]} icon={I[a]} active={editor.isActive({ textAlign: a })} onClick={() => run().setTextAlign(a).run()} />
        ))}
        <Bar />
        <Tool label="들여쓰기" icon={I.indent} onClick={() => (inList ? run().sinkListItem("listItem").run() : setBlock({ indent: Math.min(8, (Number(block.indent) || 0) + 1) }))} />
        <Tool label="내어쓰기" icon={I.outdent} onClick={() => (inList ? run().liftListItem("listItem").run() : setBlock({ indent: Math.max(0, (Number(block.indent) || 0) - 1) }))} />
      </div>
    </div>
  );
}

export function DocumentEditor({
  value,
  onChange,
  uploadImage,
}: {
  value: string;
  onChange: (html: string) => void;
  uploadImage: (file: File) => Promise<string>; // 올린 사진의 주소. 실패하면 사용자에게 보여줄 말로 예외를 던진다
}) {
  const [extensions] = useState(() => documentExtensions(true));
  const [mode, setMode] = useState<"design" | "html">("design");
  const [source, setSource] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const imagesRef = useRef<(files: File[], pos?: number) => void>(() => {});
  const pickedImage = useRef<number | null>(null); // 방금 누른 사진의 위치
  const emitted = useRef(value); // 편집기가 마지막으로 내보낸 내용

  const editor = useEditor({
    extensions,
    content: value,
    immediatelyRender: false,
    editorProps: {
      attributes: { class: "worklog-rte doc-rte min-h-full px-4 py-3 focus:outline-none", "aria-label": "본문", role: "textbox", "aria-multiline": "true" },
      // 글 맨 앞의 사진은 이미 선택된 상태로 열려, 눌러도 브라우저 커서와 어긋나 Delete가 듣지 않는다. 직접 지운다.
      handleClickOn: (view, _pos, node, nodePos) => {
        pickedImage.current = null;
        if (node.type.name !== "image") return false;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
        view.focus();
        pickedImage.current = nodePos;
        return true;
      },
      handleKeyDown: (view, event) => {
        const at = pickedImage.current;
        pickedImage.current = null;
        if (at === null || (event.key !== "Delete" && event.key !== "Backspace")) return false;
        const { selection } = view.state;
        if (!(selection instanceof NodeSelection) || selection.from !== at || selection.node.type.name !== "image") return false;
        view.dispatch(view.state.tr.delete(at, at + 1).scrollIntoView());
        return true;
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
        // 엑셀·워드는 표와 함께 그림도 넣어주므로, 글자가 있으면 글자를 우선한다.
        if (files.length === 0 || event.clipboardData?.types.includes("text/html")) return false;
        imagesRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (moved || files.length === 0) return false;
        event.preventDefault();
        event.stopPropagation();
        const images = files.filter((f) => f.type.startsWith("image/"));
        if (images.length < files.length) setNotice("본문에는 사진만 넣을 수 있습니다. 다른 파일은 위의 파일 첨부에 놓아주세요.");
        if (images.length > 0) imagesRef.current(images, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => {
      emitted.current = e.getHTML();
      onChange(emitted.current);
    },
  });

  async function addImages(files: File[], pos?: number) {
    if (!editor || files.length === 0) return;
    setNotice(null);
    setBusy((n) => n + 1);
    if (pos !== undefined) editor.commands.setTextSelection(pos);
    for (const file of files) {
      try {
        const src = await uploadImage(file);
        editor.chain().focus().insertContent([{ type: "image", attrs: { src, alt: file.name } }, { type: "paragraph" }]).run();
      } catch (err) {
        setNotice(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : `"${file.name}" 사진을 올리지 못했습니다.`);
      }
    }
    setBusy((n) => n - 1);
  }
  useEffect(() => {
    imagesRef.current = addImages;
  });

  // 임시저장한 글을 불러오는 등 밖에서 내용이 바뀐 경우에만 맞춘다. 편집기가 내보낸 값이 되돌아온 것이면
  // 건드리지 않는다(그 사이 더 입력한 글자가 지워지지 않게).
  useEffect(() => {
    if (!editor || mode !== "design" || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(value, false);
  }, [editor, value, mode]);

  if (!editor) return <div className="h-[520px] rounded-lg border border-[#ccd5da]" />;

  function switchMode(next: "design" | "html") {
    if (!editor || next === mode) return;
    if (next === "html") setSource(editor.getHTML());
    else {
      editor.commands.setContent(source, false);
      emitted.current = editor.getHTML();
      onChange(emitted.current);
    }
    setMode(next);
  }

  return (
    <div className="rounded-lg border border-[#ccd5da] bg-white focus-within:border-brine">
      {mode === "design" ? (
        <>
          <Toolbar editor={editor} onImages={(f) => void addImages(f)} onNotice={setNotice} />
          <EditorContent editor={editor} className="doc-area" onClick={() => !editor.isFocused && editor.commands.focus()} />
        </>
      ) : (
        <textarea
          className="doc-area block w-full p-4 font-mono text-[13px] leading-relaxed outline-none"
          aria-label="HTML 원본"
          spellCheck={false}
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            onChange(e.target.value);
          }}
        />
      )}
      <div className="flex items-center gap-1 border-t border-[#e3e8eb] bg-[#fafbfc] px-2 text-[13px]">
        {(["design", "html"] as const).map((m) => (
          <button key={m} type="button" className={`px-3 py-1.5 ${mode === m ? "border-t-2 border-brine font-semibold" : "text-muted"}`} aria-pressed={mode === m} onClick={() => switchMode(m)}>
            {m === "design" ? "디자인" : "HTML"}
          </button>
        ))}
        <span className={`ml-auto py-1.5 pr-2 text-xs ${notice ? "text-crimsond" : "text-muted"}`} role="status">
          {busy > 0 ? "사진 올리는 중" : (notice ?? "사진은 끌어다 놓거나 붙여넣어도 됩니다")}
        </span>
      </div>
    </div>
  );
}
