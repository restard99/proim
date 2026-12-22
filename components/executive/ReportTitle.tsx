// 보고 화면(주간업무보고/손익자료) 표 제목. 기존 제목 문자열("■ 제목 [단위: 원]")을 그대로 받아
// 앞의 ■는 떼고, 끝의 [단위 …]는 보고 양식처럼 오른쪽 알약 모양 표시로 나눠 보여준다.
export function ReportTitle({ title }: { title: string }) {
  const text = title.replace(/^■\s*/, "");
  const unit = text.match(/\[([^\]]+)\]/)?.[1] ?? null;
  const main = text.replace(/\s*\[[^\]]+\]/, "");
  return (
    <div className="rb-title">
      <h2>{main}</h2>
      {unit && <span className="rb-unit">{unit}</span>}
    </div>
  );
}
