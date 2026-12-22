import { notFound } from "next/navigation";
import { GROUPWARE_APPS } from "@/components/layout/groupware-apps";
import { ComingSoonBoard } from "@/components/layout/ComingSoonBoard";

// FEAT-018: 아직 기능이 없는 그룹웨어 메뉴의 공통 화면. 실제 라우트(예: /schedule)가 있으면 그쪽이 우선한다.
export default async function GroupwareAppPage({
  params,
}: {
  params: Promise<{ app: string; section?: string[] }>;
}) {
  const { app: key, section = [] } = await params;
  const app = GROUPWARE_APPS.find((a) => a.key === key && !a.href);
  if (!app || section.length > 1) notFound();

  const slug = section[0];
  const sub = app.sections.flatMap((s) => s.items).find((i) => i.slug === slug);
  if (slug && !sub) notFound();

  return <ComingSoonBoard title={sub?.label ?? `${app.label} 홈`} columns={app.columns} />;
}
