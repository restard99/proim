import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CommentSection } from "@/components/board/CommentSection";
import { MarkRead, PostActions, PostFiles } from "@/components/board/PostParts";
import { DocumentViewer } from "@/components/editor/DocumentViewer";
import { BOARDS } from "@/lib/board/boards";
import { getComments, getPost, getViewer } from "@/lib/board/queries";
import { kstDateTime, kstDate } from "@/lib/kst";

export default async function BoardPostPage({ params }: { params: Promise<{ board: string; id: string }> }) {
  const { board, id } = await params;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const post = await getPost(id);
  if (!post || post.board !== board) notFound();
  const comments = await getComments(id);
  const isAuthor = post.authorId === viewer.id;

  return (
    <div className="gw-page">
      <MarkRead postId={post.id} />
      <article className="max-w-6xl">
        <Link href={`/board/${post.board}`} className="text-sm text-muted hover:text-brine">
          ← {post.team ?? BOARDS[post.board].label} 목록
        </Link>
        <h1 className="mt-3 break-words text-[22px] font-bold leading-snug">
          {post.pinned && <span className="mr-2 inline-block rounded bg-brine px-2 py-0.5 align-middle text-xs font-semibold text-white">고정</span>}
          {post.isPrivate && <span className="mr-2 inline-block rounded bg-[#e3e8eb] px-2 py-0.5 align-middle text-xs font-semibold">비공개</span>}
          {post.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-inktext pb-4 text-sm text-muted">
          <span className="font-semibold text-inktext">
            {post.authorName}
            {post.authorTeam && <span className="ml-1.5 font-normal text-muted">{post.authorTeam}</span>}
          </span>
          <span className="tabular-nums">
            {kstDate(post.createdAt).slice(0, 5)}
            {kstDateTime(post.createdAt)}
          </span>
          {post.updatedAt && <span className="tabular-nums">수정 {kstDateTime(post.updatedAt)}</span>}
          <span>읽은 사람 {post.viewCount.toLocaleString("ko-KR")}명</span>
          <PostActions postId={post.id} board={post.board} canEdit={isAuthor} canDelete={isAuthor || viewer.role === "admin"} />
        </div>
        <PostFiles files={post.files.map(({ id: fileId, name, size }) => ({ id: fileId, name, size }))} />
        <div className="min-h-40 overflow-x-auto break-words py-7">
          <DocumentViewer html={post.content} />
        </div>
        <CommentSection postId={post.id} comments={comments.map((c) => ({ ...c, when: kstDateTime(c.createdAt) }))} viewerId={viewer.id} isAdmin={viewer.role === "admin"} />
      </article>
    </div>
  );
}
