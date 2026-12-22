import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import TextAlign from "@tiptap/extension-text-align";
import { FontSize } from "@/components/worklog/rte-font-size";
import { IMAGE_ROUTE } from "@/lib/board/images";

// FEAT-020: 게시판 편집기와 글 보기가 함께 쓰는 문서 규격. 여기 없는 태그·속성은 저장된 HTML에 있어도 화면에 나오지 않는다.

export const FONTS = [
  { label: "기본 글꼴", value: "" },
  { label: "맑은 고딕", value: "Malgun Gothic" },
  { label: "굴림", value: "Gulim" },
  { label: "돋움", value: "Dotum" },
  { label: "바탕", value: "Batang" },
  { label: "궁서", value: "Gungsuh" },
  { label: "Arial", value: "Arial" },
  { label: "Times New Roman", value: "Times New Roman" },
];
const FONT_NAMES = new Set(FONTS.map((f) => f.value).filter(Boolean));
const KOREAN_FONT: Record<string, string> = { "맑은 고딕": "Malgun Gothic", 굴림: "Gulim", 돋움: "Dotum", 바탕: "Batang", 궁서: "Gungsuh" };

const TextLook = Extension.create({
  name: "textLook",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const first = el.style.fontFamily.split(",")[0].replace(/["']/g, "").trim();
              const name = KOREAN_FONT[first] ?? first;
              return FONT_NAMES.has(name) ? name : null;
            },
            renderHTML: (a: Record<string, string | null>) => (a.fontFamily ? { style: `font-family: "${a.fontFamily}", sans-serif` } : {}),
          },
          backgroundColor: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
            renderHTML: (a: Record<string, string | null>) => (a.backgroundColor ? { style: `background-color: ${a.backgroundColor}` } : {}),
          },
        },
      },
      {
        types: ["paragraph", "heading"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => (/^[1-3](\.\d+)?$/.test(el.style.lineHeight) ? el.style.lineHeight : null),
            renderHTML: (a: Record<string, string | null>) => (a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {}),
          },
          indent: {
            default: 0,
            parseHTML: (el: HTMLElement) => Math.min(8, Math.max(0, Math.round(parseFloat(el.style.marginLeft) / 2) || 0)),
            renderHTML: (a: Record<string, number>) => (a.indent ? { style: `margin-left: ${a.indent * 2}em` } : {}),
          },
        },
      },
    ];
  },
});

const script = (name: "subscript" | "superscript", tag: "sub" | "sup") =>
  Mark.create({
    name,
    excludes: name === "subscript" ? "superscript" : "subscript",
    parseHTML: () => [{ tag }],
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  });

// 그룹웨어에 올린 사진만 보여준다. 외부 주소의 사진은 열람 기록이 밖으로 새거나 나중에 깨질 수 있어 받지 않는다.
const BoardImage = Node.create({
  name: "image",
  group: "block",
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => (/^(25|50|75|100)%$/.test(el.style.width) ? el.style.width : null),
        renderHTML: (a: Record<string, string | null>) => (a.width ? { style: `width: ${a.width}` } : {}),
      },
    };
  },
  parseHTML: () => [
    { tag: "img[src]", getAttrs: (el) => ((el as HTMLElement).getAttribute("src")?.startsWith(IMAGE_ROUTE) ? null : false) },
  ],
  renderHTML: ({ HTMLAttributes }) => ["img", mergeAttributes(HTMLAttributes)],
});

const cellColor = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
    renderHTML: (a: Record<string, string | null>) => (a.backgroundColor ? { style: `background-color: ${a.backgroundColor}` } : {}),
  },
};

export const documentExtensions = (editable: boolean) => [
  StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
  Underline,
  TextStyle,
  Color,
  FontSize,
  TextLook,
  script("subscript", "sub"),
  script("superscript", "sup"),
  TextAlign.configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
  Table.configure({ resizable: editable }),
  TableRow,
  TableHeader.extend({
    addAttributes() {
      return { ...this.parent?.(), ...cellColor };
    },
  }),
  TableCell.extend({
    addAttributes() {
      return { ...this.parent?.(), ...cellColor };
    },
  }),
  BoardImage,
];
