import {
  ADMIN_NAV_ITEMS,
  BUSINESS_MENU_ITEMS,
  type NavItem,
} from "./nav-items";

// FEAT-018: 그룹웨어 전체 메뉴 정의. 왼쪽 앱 막대, 하위 메뉴, 전체 메뉴, 메뉴 검색, 준비 중 화면이
// 모두 이 목록 하나를 쓴다. 기능을 새로 만들면 실제 라우트(app/(app)/<key>/...)를 추가하고 ready로 바꾸면 된다.

export type SubMenu = { slug: string; label: string; href?: string; ready?: boolean };
export type SubMenuSection = { title: string; items: SubMenu[] };
export type GroupwareApp = {
  key: string;
  label: string;
  icon: string; // 24x24 선 아이콘 path
  href?: string; // 없으면 /<key>
  rail?: boolean; // 왼쪽 앱 막대에 표시 (목록 순서대로)
  ready?: boolean;
  action?: string; // 하위 메뉴 맨 위의 주요 버튼 이름
  actionHref?: string; // 없으면 버튼이 "준비 중"으로 비활성화된다
  columns?: string[]; // 준비 중 화면에 미리 보여줄 표 머리글
  sections: SubMenuSection[];
};

const items = (...pairs: [string, string][]): SubMenu[] => pairs.map(([slug, label]) => ({ slug, label }));

export const ICONS = {
  home: "M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1v-8Z",
  grid: "M5 5h1v1H5V5ZM11.5 5h1v1h-1V5ZM18 5h1v1h-1V5ZM5 11.5h1v1H5v-1ZM11.5 11.5h1v1h-1v-1ZM18 11.5h1v1h-1v-1ZM5 18h1v1H5v-1ZM11.5 18h1v1h-1v-1ZM18 18h1v1h-1v-1Z",
  gear: "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9L12 3ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM16 16l4 4",
  close: "M6 6l12 12M18 6 6 18",
  memo: "M6 4h12a2 2 0 0 1 2 2v8l-6 6H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM20 14h-4a2 2 0 0 0-2 2v4M8 9h8M8 13h3",
  dockOpen: "M4 4h16v16H4V4ZM15 4v16M11 9.5 8.5 12l2.5 2.5",
  dockClose: "M4 4h16v16H4V4ZM15 4v16M8.5 9.5 11 12l-2.5 2.5",
  org: "M9.5 3.5h5v5h-5v-5ZM4 15.5h5v5H4v-5ZM15 15.5h5v5h-5v-5ZM12 8.5V12M6.5 15.5V12h11v3.5",
  menu: "M4 7h16M4 12h16M4 17h16",
  chart: "M4 20h16M6.5 20v-7h3v7M11 20V5h3v15M15.5 20V9.5h3V20",
  logout: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
};

export const GROUPWARE_APPS: GroupwareApp[] = [
  {
    key: "mail",
    label: "메일",
    icon: "M4 6h16v12H4V6ZM4 7l8 6 8-6",
    rail: true,
    action: "메일쓰기",
    columns: ["보낸사람", "제목", "받은시간", "크기"],
    sections: [
      {
        title: "메일함",
        items: items(
          ["inbox", "받은메일함"],
          ["sent", "보낸메일함"],
          ["drafts", "임시보관함"],
          ["scheduled", "예약메일함"],
          ["spam", "스팸메일함"],
          ["trash", "휴지통"],
        ),
      },
      { title: "빠른 검색", items: items(["today", "오늘온메일"], ["starred", "중요메일"], ["unread", "안읽은메일"]) },
    ],
  },
  {
    key: "approval",
    label: "결재",
    icon: "M4 19h16M7 15l9-9 3 3-9 9H7v-3ZM14 8l3 3",
    rail: true,
    action: "새 결재 진행",
    columns: ["기안일", "결재양식", "긴급", "제목", "첨부", "결재상태"],
    sections: [
      {
        title: "결재하기",
        items: items(
          ["waiting", "결재 대기 문서"],
          ["received", "결재 수신 문서"],
          ["reference", "참조/열람 대기 문서"],
          ["upcoming", "결재 예정 문서"],
        ),
      },
      {
        title: "개인 결재함",
        items: items(
          ["my-drafts", "기안 문서함"],
          ["temporary", "임시 저장함"],
          ["approved", "결재 문서함"],
          ["my-reference", "참조/열람 문서함"],
          ["my-received", "수신 문서함"],
          ["my-sent", "발송 문서함"],
          ["official", "공문 문서함"],
        ),
      },
      { title: "부서 결재함", items: items(["team-drafts", "부서 기안 완료함"], ["team-reference", "부서 참조함"]) },
    ],
  },
  {
    key: "project",
    label: "프로젝트",
    icon: "M4 4h6v6H4V4ZM14 4h6v6h-6V4ZM4 14h6v6H4v-6ZM14 14h6v6h-6v-6Z",
    rail: true,
    action: "프로젝트 만들기",
    columns: ["프로젝트", "담당자", "기간", "진행률", "상태"],
    sections: [{ title: "프로젝트", items: items(["mine", "내 프로젝트"], ["shared", "참여 프로젝트"], ["done", "완료된 프로젝트"]) }],
  },
  {
    key: "schedule",
    label: "캘린더",
    icon: "M4 6h16v14H4V6ZM8 3v5M16 3v5M4 11h16",
    rail: true,
    ready: true,
    action: "일정등록",
    actionHref: "/schedule/write",
    sections: [
      {
        title: "내 캘린더",
        items: [
          { slug: "", label: "전체 일정", ready: true },
          { slug: "mine", label: "내 일정", ready: true },
        ],
      },
      {
        title: "공유 캘린더",
        items: [
          { slug: "team", label: "부서 일정", ready: true },
          { slug: "company", label: "전사 일정", ready: true },
        ],
      },
    ],
  },
  {
    key: "board",
    label: "게시판",
    icon: "M6 5h12v15H6V5ZM9 3h6v4H9V3ZM9 11h6M9 15h6",
    rail: true,
    ready: true,
    action: "글쓰기",
    actionHref: "/board/write",
    sections: [
      {
        title: "전사게시판",
        items: [
          { slug: "notice", label: "전사 공지", ready: true },
          { slug: "news", label: "전사 알림", ready: true },
        ],
      },
      { title: "부서게시판", items: [{ slug: "team", label: "우리 부서 게시판", ready: true }] },
    ],
  },
  {
    key: "report",
    label: "보고",
    icon: "M6 3h8l4 4v14H6V3ZM14 3v4h4M9 12h6M9 16h6",
    href: "/worklog",
    rail: true,
    ready: true,
    sections: [{ title: "업무보고", items: [{ slug: "worklog", label: "업무일지", href: "/worklog", ready: true }] }],
  },
  {
    key: "attendance",
    label: "근태",
    icon: "M4 8h16v11H4V8ZM9 8V5h6v3M4 13h16M11 13v2h2v-2",
    rail: true,
    columns: ["날짜", "출근", "퇴근", "근무시간", "상태"],
    sections: [
      { title: "근태관리", items: items(["mine", "내 근태 현황"], ["plan", "내 근무 계획"]) },
      { title: "부서 근태", items: items(["team", "부서 근태 현황"], ["team-stats", "부서 근태 통계"]) },
    ],
  },
  {
    key: "leave",
    label: "휴가",
    icon: "M4 20h16M12 20c0-6 1-9 3-11M15 9c-4-3-8-2-10 2 4-1 7-1 10-2ZM15 9c2-3 4-4 6-3-1 2-3 3-6 3ZM15 9c1 2 3 3 5 5 0-3-2-5-5-5Z",
    rail: true,
    action: "휴가 신청",
    columns: ["신청일", "휴가 종류", "기간", "사용 일수", "상태"],
    sections: [
      { title: "내 휴가", items: items(["status", "내 휴가 현황"], ["history", "신청 내역"]) },
      { title: "부서 휴가", items: items(["team", "부서 휴가 현황"]) },
    ],
  },
  {
    key: "ai",
    label: "AI",
    icon: "M12 3l2 6 6 3-6 3-2 6-2-6-6-3 6-3 2-6Z",
    sections: [{ title: "AI", items: items(["chat", "AI 업무 도우미"], ["history", "대화 기록"]) }],
  },
  {
    key: "contacts",
    label: "주소록",
    icon: "M6 4h13v16H6V4ZM4 8h3M4 12h3M4 16h3M12.5 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM9 16c1-3 6-3 7 0",
    rail: true,
    ready: true,
    sections: [
      { title: "주소록", items: [{ slug: "", label: "전사 주소록", ready: true }, ...items(["mine", "개인 주소록"], ["shared", "공용 주소록"])] },
    ],
  },
  {
    key: "reservation",
    label: "예약",
    icon: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4.5l3 1.8",
    rail: true,
    action: "예약하기",
    columns: ["예약일", "자산", "시간", "예약자", "상태"],
    sections: [{ title: "예약/대여", items: items(["mine", "내 예약 현황"], ["rooms", "회의실"], ["cars", "차량"], ["items", "비품"]) }],
  },
  {
    key: "survey",
    label: "설문",
    icon: "M10.5 5a7.5 7.5 0 1 0 8.5 8.5h-8.5V5ZM14 3.5V10h6.5A6.5 6.5 0 0 0 14 3.5Z",
    rail: true,
    action: "설문작성",
    columns: ["상태", "설문 제목", "기간", "작성자"],
    sections: [{ title: "설문", items: items(["open", "진행중인 설문"], ["closed", "마감된 설문"], ["mine", "내가 만든 설문"]) }],
  },
  {
    key: "archive",
    label: "전사결재함",
    icon: "M4 5h16v4H4V5ZM5 9v11h14V9M10 13h4",
    rail: true,
    columns: ["완료일", "문서번호", "제목", "기안자", "부서"],
    sections: [{ title: "전사결재함", items: items(["all", "전체 문서"], ["by-form", "양식별 문서"], ["official", "공문 발송함"]) }],
  },
  {
    key: "documents",
    label: "문서",
    icon: "M3 6h7l2 2h9v11H3V6Z",
    rail: true,
    action: "문서 등록",
    columns: ["문서명", "보존연한", "등록자", "등록일"],
    sections: [{ title: "문서함", items: items(["company", "전사 문서함"], ["team", "부서 문서함"], ["recent", "최근 문서"]) }],
  },
  {
    key: "community",
    label: "커뮤니티",
    icon: "M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6l-4 3.5V17H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM8 9.5h8M8 13h5",
    rail: true,
    action: "커뮤니티 만들기",
    columns: ["커뮤니티", "멤버", "최근 글", "개설일"],
    sections: [{ title: "커뮤니티", items: items(["mine", "가입 커뮤니티"], ["all", "전체 커뮤니티"]) }],
  },
  {
    key: "todo",
    label: "ToDO+",
    icon: "M5.5 5h13A1.5 1.5 0 0 1 20 6.5v2A1.5 1.5 0 0 1 18.5 10h-13A1.5 1.5 0 0 1 4 8.5v-2A1.5 1.5 0 0 1 5.5 5ZM5.5 14h13a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-2A1.5 1.5 0 0 1 5.5 14Z",
    rail: true,
    action: "할 일 추가",
    columns: ["할 일", "담당자", "기한", "상태"],
    sections: [{ title: "ToDO+", items: items(["mine", "내 할 일"], ["shared", "공유받은 할 일"], ["done", "완료한 일"]) }],
  },
  {
    key: "hr",
    label: "인사",
    icon: "M4 5h16v14H4V5ZM9 9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3ZM6.5 16c.5-2 4.5-2 5 0M14 10h3M14 14h3",
    rail: true,
    columns: ["이름", "부서", "직급", "입사일"],
    sections: [{ title: "인사", items: items(["mine", "내 인사정보"], ["certificate", "증명서 신청"], ["orders", "인사발령"]) }],
  },
  {
    key: "payroll",
    label: "급여",
    icon: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM14.8 9.6c-.5-1-1.5-1.5-2.8-1.5-1.6 0-2.7.8-2.7 2 0 2.7 5.6 1.200 5.6 3.900 0 1.200-1.200 2-2.900 2-1.400 0-2.5-.6-3-1.7M12 6.7v10.6",
    rail: true,
    columns: ["지급월", "지급일", "구분"],
    sections: [{ title: "급여", items: items(["slips", "급여명세서"], ["tax", "연말정산"]) }],
  },
  {
    key: "contract",
    label: "계약",
    icon: "M6 3h12v18H6V3ZM9 8h6M9 12h4M12 17l4-4 1 1-4 4h-1v-1Z",
    rail: true,
    columns: ["계약명", "계약 기간", "서명 상태"],
    sections: [{ title: "계약", items: items(["waiting", "서명 대기"], ["done", "완료된 계약"]) }],
  },
  {
    key: "education",
    label: "교육",
    icon: "M3 9l9-4 9 4-9 4-9-4ZM7 11v5c3 2 7 2 10 0v-5",
    rail: true,
    columns: ["과정명", "교육 기간", "진도율", "상태"],
    sections: [{ title: "교육", items: items(["mine", "내 강의실"], ["courses", "교육 과정"], ["done", "수료 내역"]) }],
  },
  {
    key: "expense",
    label: "경비",
    icon: "M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h6",
    rail: true,
    action: "경비 청구",
    columns: ["사용일", "구분", "사용처", "금액", "상태"],
    sections: [{ title: "경비", items: items(["card", "법인카드"], ["receipts", "경비/일반 영수증"], ["claims", "청구 내역"]) }],
  },
  {
    key: "vehicle",
    label: "차량일지",
    icon: "M4 13l2-6h12l2 6v5H4v-5ZM4 13h16M7.5 18v2M16.5 18v2M7 15.5h1M16 15.5h1",
    rail: true,
    action: "운행 기록",
    columns: ["운행일", "차량", "출발지", "도착지", "주행거리"],
    sections: [{ title: "차량일지", items: items(["logs", "운행 기록"], ["cars", "차량 목록"]) }],
  },
  {
    key: "drive",
    label: "드라이브",
    icon: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 11a3.5 3.5 0 0 1 0 7H7Z",
    rail: true,
    action: "파일 올리기",
    columns: ["이름", "소유자", "수정일", "크기"],
    sections: [{ title: "드라이브", items: items(["mine", "내 드라이브"], ["shared", "공유 드라이브"], ["recent", "최근 파일"]) }],
  },
];

export const appHref = (app: GroupwareApp) => app.href ?? `/${app.key}`;
export const subHref = (app: GroupwareApp, sub: SubMenu) => sub.href ?? (sub.slug ? `/${app.key}/${sub.slug}` : `/${app.key}`);

// 임원 보고 화면은 "보고" 앱의 하위 메뉴로, 나머지 업무 화면은 "경영업무" 앱의 하위 메뉴로 보여준다.
const REPORT_HREFS = new Set(["/executive/report", "/executive/pl"]);

export type ShellSubMenu = { label: string; href: string; ready: boolean };
export type ShellApp = {
  key: string;
  label: string;
  icon: string;
  href: string;
  rail: boolean;
  ready: boolean;
  action?: string;
  actionHref?: string;
  sections: { title: string; items: ShellSubMenu[] }[];
};

// 이 사용자에게 보이는 앱과 하위 메뉴 전체. 업무 메뉴는 서버에서 권한으로 거른 목록(businessNavItems)만 쓴다.
export function buildShellApps(businessNavItems: NavItem[], adminNavItems: NavItem[]): ShellApp[] {
  const toSub = (item: NavItem): ShellSubMenu => ({ label: item.label, href: item.href, ready: true });
  const apps: ShellApp[] = GROUPWARE_APPS.map((app) => ({
    key: app.key,
    label: app.label,
    icon: app.icon,
    href: appHref(app),
    rail: Boolean(app.rail),
    ready: Boolean(app.ready),
    action: app.action,
    actionHref: app.actionHref,
    sections: app.sections.map((s) => ({
      title: s.title,
      items: s.items.map((i) => ({ label: i.label, href: subHref(app, i), ready: Boolean(i.ready) })),
    })),
  }));

  const executive = businessNavItems.filter((i) => REPORT_HREFS.has(i.href));
  if (executive.length > 0) {
    apps.find((a) => a.key === "report")!.sections.push({ title: "임원 보고", items: executive.map(toSub) });
  }

  const erp = businessNavItems.filter((i) => !REPORT_HREFS.has(i.href));
  if (erp.length > 0) {
    const groups = new Map<string, ShellSubMenu[]>();
    for (const item of erp) {
      const group = BUSINESS_MENU_ITEMS.find((e) => e.item.href === item.href)?.group ?? "업무";
      groups.set(group, [...(groups.get(group) ?? []), toSub(item)]);
    }
    apps.unshift({
      key: "erp",
      label: "경영업무",
      icon: ICONS.chart,
      href: erp[0].href,
      rail: true,
      ready: true,
      sections: [...groups].map(([title, list]) => ({ title: title === "관리자" ? "재무" : title, items: list })),
    });
  }

  if (adminNavItems.length > 0) {
    apps.push({
      key: "admin",
      label: "관리자",
      icon: ICONS.gear,
      href: ADMIN_NAV_ITEMS[0].href,
      rail: false,
      ready: true,
      sections: [{ title: "관리자 설정", items: adminNavItems.map(toSub) }],
    });
  }
  return apps;
}

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

// 현재 주소가 속한 앱과 하위 메뉴. 가장 길게 일치하는 주소를 고른다(/schedule 과 /schedule/team 구분).
export function findCurrent(apps: ShellApp[], pathname: string): { app?: ShellApp; item?: ShellSubMenu } {
  let best: { app?: ShellApp; item?: ShellSubMenu } = {};
  for (const app of apps) {
    for (const item of app.sections.flatMap((s) => s.items)) {
      if (under(pathname, item.href) && item.href.length > (best.item?.href.length ?? 0)) best = { app, item };
    }
  }
  if (best.app) return best;
  return { app: apps.find((a) => under(pathname, a.href)) };
}
