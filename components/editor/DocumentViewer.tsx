"use client";

import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { documentExtensions } from "./extensions";

export function DocumentViewer({ html }: { html: string }) {
  const [extensions] = useState(() => documentExtensions(false));
  const editor = useEditor({
    extensions,
    content: html,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "worklog-rte doc-rte" } },
  });
  return editor && <EditorContent editor={editor} />;
}
