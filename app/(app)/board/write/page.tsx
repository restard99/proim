import { notFound, redirect } from "next/navigation";
import { BoardEditor } from "@/components/board/BoardEditor";
import { BOARDS, canPin, canWriteBoard, isBoardKey, type BoardKey } from "@/lib/board/boards";
import { getPost, getViewer } from "@/lib/board/queries";

export default async function BoardWritePage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string | string[]; id?: string | string[] }>;
}) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const id = typeof sp.id === "string" ? sp.id : undefined;
  const post = id ? await getPost(id) : null;
  if (id && (!post || post.authorId !== viewer.id)) notFound();

  const writable = (Object.keys(BOARDS) as BoardKey[]).filter((k) => canWriteBoard(k, viewer.role, viewer.team));
  const wanted = typeof sp.board === "string" ? sp.board : undefined;
  const initialBoard = post?.board ?? (isBoardKey(wanted) && writable.includes(wanted) ? wanted : writable[0]);

  return (
    <div className="gw-page">
      <h1 className="gw-page-title">{post ? "글 수정" : "글쓰기"}</h1>
      <BoardEditor
        key={post?.id ?? "new"}
        userId={viewer.id}
        boards={(post ? [post.board] : writable).map((k) => ({
          key: k,
          label: k === "team" ? `${post?.team ?? viewer.team} 게시판` : BOARDS[k].label,
          group: k === "team" ? "부서게시판" : "전사게시판",
        }))}
        initialBoard={initialBoard}
        canPin={canPin(viewer.role)}
        post={post && { id: post.id, title: post.title, content: post.content, pinned: post.pinned, isPrivate: post.isPrivate, files: post.files }}
      />
    </div>
  );
}
