export function ComingSoonBoard({ title, columns }: { title: string; columns?: string[] }) {
  return (
    <div className="gw-page">
      <h1 className="gw-page-title">{title}</h1>
      <div className="mt-6 overflow-x-auto">
        {columns && (
          <table className="gw-table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
          </table>
        )}
      </div>
      <div className="py-20 text-center">
        <p className="text-[15px] font-semibold text-inktext">준비 중인 메뉴입니다</p>
        <p className="mt-1.5 text-sm text-muted">기능이 완성되면 이 자리에서 바로 쓸 수 있습니다.</p>
      </div>
    </div>
  );
}
