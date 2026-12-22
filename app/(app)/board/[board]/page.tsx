import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BoardTable } from "@/components/board/BoardTable";
import { BOARDS, canWriteBoard, isBoardKey } from "@/lib/board/boards";
import { PAGE_SIZE, getBoardPage, getViewer } from "@/lib/board/queries";

export default async function BoardListPage({
  params,
  searchParams,
}: {
  params: Promise<{ board: string }>;
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  const { board } = await params;
  if (!isBoardKey(board)) notFound();
  const sp = await searchParams;
  const query = String(sp.q ?? "").trim().slice(0, 100);
  const page = Math.min(100000, Math.max(1, Math.trunc(Number(sp.page)) || 1));
  const viewer = await getViewer();
  if (!viewer) redirect("/login");

  const result = await getBoardPage(board, { query, page });
  const lastPage = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));
  const pageHref = (p: number) => `/board/${board}?${new URLSearchParams({ ...(query && { q: query }), page: String(p) })}`;
  const allTeams = board === "team" && !viewer.team;

  return (
    <div className="gw-page">
      <h1 className="gw-page-title">{allTeams ? "부서 게시판" : BOARDS[board].label}</h1>
      <p className="mt-1 text-sm text-muted">
        {allTeams && viewer.role === "admin" ? "관리자는 모든 부서의 글을 볼 수 있습니다." : BOARDS[board].description}
      </p>
      <div className="mb-4 mt-5 flex flex-wrap items-center gap-2">
        <form className="flex min-w-0 flex-1 gap-2 sm:flex-none" role="search">
          <input type="search" name="q" defaultValue={query} placeholder="제목 검색" aria-label="제목 검색" className="gw-input min-w-0 flex-1 sm:w-64" />
          <button type="submit" className="gw-btn">
            검색
          </button>
        </form>
        {canWriteBoard(board, viewer.role, viewer.team) && (
          <Link href={`/board/write?board=${board}`} className="gw-btn gw-btn-main ml-auto">
            글쓰기
          </Link>
        )}
      </div>

      {result === null ? (
        <p className="py-16 text-center text-sm text-crimsond">게시글을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p>
      ) : result.items.length === 0 ? (
        <p className="border-y border-mist py-16 text-center text-sm text-muted">{query ? `"${query}" 검색 결과가 없습니다.` : "등록된 글이 없습니다."}</p>
      ) : (
        <BoardTable items={result.items} showTeam={allTeams} />
      )}

      {lastPage > 1 && (
        <nav className="mt-6 flex items-center justify-center gap-4 text-sm" aria-label="쪽 이동">
          {page > 1 && (
            <Link href={pageHref(Math.min(page - 1, lastPage))} className="gw-pill">
              이전
            </Link>
          )}
          <span className="tabular-nums">
            {page} / {lastPage}
          </span>
          {page < lastPage && (
            <Link href={pageHref(page + 1)} className="gw-pill">
              다음
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
