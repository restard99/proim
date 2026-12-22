import Link from "next/link";
import { BoardTable } from "@/components/board/BoardTable";
import { BOARDS, type BoardKey } from "@/lib/board/boards";
import { getRecentPosts, getViewer } from "@/lib/board/queries";

export default async function BoardHomePage() {
  const viewer = await getViewer();
  const keys: BoardKey[] = viewer?.team || viewer?.role === "admin" ? ["notice", "news", "team"] : ["notice", "news"];
  const lists = await Promise.all(keys.map((k) => getRecentPosts([k], 5)));

  return (
    <div className="gw-page space-y-10">
      <h1 className="gw-page-title">게시판 홈</h1>
      {keys.map((key, i) => (
        <section key={key}>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-bold">{key === "team" && !viewer?.team ? "부서 게시판" : BOARDS[key].label}</h2>
            <Link href={`/board/${key}`} className="text-[13px] text-muted hover:text-brine" aria-label={`${BOARDS[key].label} 전체 보기`}>
              전체 보기
            </Link>
          </div>
          {lists[i] === null ? (
            <p className="py-8 text-center text-sm text-crimsond">게시글을 불러오지 못했습니다. 새로고침해 주세요.</p>
          ) : lists[i].length === 0 ? (
            <p className="border-y border-mist py-8 text-center text-sm text-muted">등록된 글이 없습니다.</p>
          ) : (
            <BoardTable items={lists[i]} showTeam={key === "team" && !viewer?.team} />
          )}
        </section>
      ))}
    </div>
  );
}
