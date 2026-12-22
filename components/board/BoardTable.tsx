import Link from "next/link";
import type { BoardListItem } from "@/lib/board/queries";
import { kstDate } from "@/lib/kst";

export function PostTitle({ item }: { item: BoardListItem }) {
  return (
    <Link href={`/board/${item.board}/${item.id}`} className={`flex min-w-0 items-center gap-1.5 hover:text-brine ${item.read ? "" : "font-semibold"}`}>
      <span className="truncate">{item.title}</span>
      {item.comments > 0 && (
        <span className="shrink-0 text-xs font-semibold text-brine" aria-label={`댓글 ${item.comments}개`}>
          [{item.comments}]
        </span>
      )}
      {item.files > 0 && <span className="shrink-0 rounded bg-[#eef2f4] px-1.5 text-[11px] font-medium text-muted">첨부 {item.files}</span>}
      {!item.read && <span className="shrink-0 text-[11px] font-bold text-crimson">새 글</span>}
    </Link>
  );
}

export function BoardTable({ items, showTeam = false }: { items: BoardListItem[]; showTeam?: boolean }) {
  return (
    <table className="gw-table gw-board">
      <thead>
        <tr>
          <th scope="col">제목</th>
          {showTeam && (
            <th scope="col" className="w-32">
              부서
            </th>
          )}
          <th scope="col" className="w-28">
            작성자
          </th>
          <th scope="col" className="w-32">
            작성일
          </th>
          <th scope="col" className="w-20 !text-right">
            조회
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id} className={item.pinned ? "bg-[#f3f9fa]" : undefined}>
            <td className="gw-board-title">
              <div className="flex min-w-0 items-center gap-2">
                {item.pinned && <span className="shrink-0 rounded bg-brine px-1.5 py-0.5 text-[11px] font-semibold text-white">고정</span>}
                {item.isPrivate && <span className="shrink-0 rounded bg-[#e3e8eb] px-1.5 py-0.5 text-[11px] font-semibold">비공개</span>}
                <PostTitle item={item} />
              </div>
            </td>
            {showTeam && <td>{item.team}</td>}
            <td>{item.authorName}</td>
            <td className="tabular-nums">{kstDate(item.createdAt)}</td>
            <td className="gw-board-views text-right tabular-nums">{item.viewCount.toLocaleString("ko-KR")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
