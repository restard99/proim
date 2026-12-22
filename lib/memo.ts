export const MEMO_COLORS = {
  yellow: { label: "노랑", value: "#fff7b5" },
  pink: { label: "분홍", value: "#ffe1e6" },
  green: { label: "초록", value: "#dff3d8" },
  blue: { label: "파랑", value: "#dcecfb" },
  purple: { label: "보라", value: "#eae2fa" },
  gray: { label: "회색", value: "#eceff1" },
} as const;
export type MemoColor = keyof typeof MEMO_COLORS;
export const isMemoColor = (v: unknown): v is MemoColor => typeof v === "string" && Object.hasOwn(MEMO_COLORS, v);
export const MEMO_MAX = 2000;

export type Memo = { id: string; content: string; color: MemoColor; updatedAt: string };

// 목록과 검색에 쓰는 글자만 뽑는다(브라우저 전용). 저장된 HTML을 화면에 그대로 넣지 않기 위한 것이기도 하다.
export function memoText(html: string): string {
  const lines: string[] = [];
  const walk = (parent: Element, prefix = "") => {
    [...parent.children].forEach((el, i) => {
      if (el.tagName === "UL" || el.tagName === "OL") {
        [...el.children].forEach((li, n) => {
          const mark = li.getAttribute("data-type") === "taskItem" ? (li.getAttribute("data-checked") === "true" ? "☑ " : "☐ ") : el.tagName === "OL" ? `${n + 1}. ` : "• ";
          walk(li.querySelector(":scope > div") ?? li, mark);
        });
      } else if (el.tagName !== "LABEL") {
        el.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
        lines.push((i === 0 ? prefix : "") + (el.textContent ?? ""));
      }
    });
  };
  walk(new DOMParser().parseFromString(html, "text/html").body);
  return lines.join("\n").trim();
}
