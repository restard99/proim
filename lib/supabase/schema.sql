-- SaaS 전환 대비: 모든 테이블에 tenant_id 필수 적용

-- 테넌트 테이블 (회사 단위)
CREATE TABLE tenants (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 사용자 프로필 (auth.users 확장)
CREATE TABLE profiles (
  id         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  full_name  TEXT,
  role       TEXT DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Row Level Security 활성화
ALTER TABLE tenants  ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- RLS 정책: 본인 테넌트 데이터만 접근 가능
CREATE POLICY "profiles_tenant_isolation" ON profiles
  USING (
    tenant_id = (SELECT tenant_id FROM profiles WHERE id = auth.uid())
  );

-- RLS 정책: 본인 테넌트만 접근 가능
CREATE POLICY "tenants_tenant_isolation" ON tenants
  USING (
    id = (SELECT tenant_id FROM profiles WHERE id = auth.uid())
  );

-- 인덱스: RLS 정책 성능 최적화
CREATE INDEX ON profiles(tenant_id);

-- ============================================================
-- FEAT-001-login: 회원가입 승인 흐름 + 이름+소속팀 로그인 식별자
-- ============================================================

-- role을 4개 역할로 확장 (member=팀원, leader=팀장, ceo=대표, admin=시스템 관리자)
ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_check CHECK (role IN ('member', 'leader', 'ceo', 'admin'));

ALTER TABLE profiles
  ADD COLUMN team        TEXT,
  ADD COLUMN status       TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN approved_by  UUID REFERENCES auth.users(id),
  ADD COLUMN approved_at  TIMESTAMPTZ;

-- 이름+소속팀을 로그인 식별자로 사용 → 테넌트 내 (이름, 소속팀) 조합 중복 방지
-- 동명이인이어도 소속팀이 다르면 별도 계정으로 가입 가능
ALTER TABLE profiles ADD CONSTRAINT profiles_tenant_name_team_unique UNIQUE (tenant_id, full_name, team);

CREATE INDEX ON profiles(tenant_id, status);

-- 기존 profiles_tenant_isolation은 FOR 절이 없어 INSERT/UPDATE에도 적용되는데,
-- 이는 (1) 최초 가입 INSERT가 항상 막히는 버그(본인 프로필이 아직 없어 tenant_id가 NULL)와
-- (2) role/status를 사용자가 스스로 UPDATE해 관리자로 자기 승격할 수 있는 권한 상승 구멍을 만든다.
-- SELECT 전용으로 좁히고, INSERT/관리자 UPDATE는 아래 전용 정책으로 분리한다.
DROP POLICY IF EXISTS "profiles_tenant_isolation" ON profiles;
DROP POLICY IF EXISTS "profiles_tenant_isolation_select" ON profiles;
DROP POLICY IF EXISTS "tenants_tenant_isolation" ON tenants;

-- 본인의 tenant_id 조회용 SECURITY DEFINER 함수.
-- profiles 정책 안에서 profiles를 다시 셀프 서브쿼리로 조회하면 Postgres가
-- 그 서브쿼리에도 같은 정책을 재적용하려다 "infinite recursion detected in
-- policy for relation profiles" 오류를 낼 수 있다 (실사용 중 실제로 로그인 후
-- 상태 조회가 실패해 "승인 대기"로 잘못 표시되는 형태로 나타났다).
-- SECURITY DEFINER 함수는 내부적으로 RLS를 우회해 조회하므로 이 문제가 없다.
CREATE OR REPLACE FUNCTION public.my_tenant_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tenant_id FROM profiles WHERE id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_tenant_id() TO authenticated;

CREATE POLICY "profiles_tenant_isolation_select" ON profiles
  FOR SELECT
  USING ( tenant_id = public.my_tenant_id() );

CREATE POLICY "tenants_tenant_isolation" ON tenants
  FOR SELECT
  USING ( id = public.my_tenant_id() );

-- 신규 가입자가 자기 자신의 프로필만 생성할 수 있도록 허용 (부트스트랩)
CREATE POLICY "profiles_self_insert" ON profiles
  FOR INSERT
  WITH CHECK ( id = auth.uid() );

-- 관리자 여부 확인용 SECURITY DEFINER 함수.
-- profiles를 자기 자신에 상관 서브쿼리로 재조인하는 정책은 Postgres에서
-- infinite recursion 에러를 일으킬 수 있어, RLS를 우회하는 함수로 감싼다.
CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'admin' AND tenant_id = p_tenant_id
  );
$$;
REVOKE ALL ON FUNCTION public.is_tenant_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_tenant_admin(UUID) TO authenticated;

-- 관리자는 같은 테넌트의 모든 프로필을 조회·수정(승인/반려) 가능
CREATE POLICY "profiles_admin_manage" ON profiles
  FOR ALL
  USING ( public.is_tenant_admin(tenant_id) )
  WITH CHECK ( public.is_tenant_admin(tenant_id) );

-- 로그인/가입 화면은 인증 전(anon) 상태에서 이름+소속팀으로 계정을 조회해야 하므로,
-- 위 RLS로는 접근할 수 없다. 필요한 정보만 반환하는 전용 RPC로 최소 권한 노출한다.

-- 이름+소속팀으로 로그인용 합성 이메일만 조회 (status는 반환하지 않음:
-- 비밀번호 검증 이전 요청으로 계정 존재/승인여부를 알아낼 수 없도록 함)
CREATE OR REPLACE FUNCTION public.lookup_auth_email(p_tenant_id UUID, p_full_name TEXT, p_team TEXT)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT au.email
  FROM profiles p JOIN auth.users au ON au.id = p.id
  WHERE p.tenant_id = p_tenant_id AND p.full_name = p_full_name AND p.team = p_team
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.lookup_auth_email(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_auth_email(UUID, TEXT, TEXT) TO anon, authenticated;

-- 가입 시 이름+소속팀 중복 여부 사전 확인
CREATE OR REPLACE FUNCTION public.profile_name_team_taken(p_tenant_id UUID, p_full_name TEXT, p_team TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE tenant_id = p_tenant_id AND full_name = p_full_name AND team = p_team
  );
$$;
REVOKE ALL ON FUNCTION public.profile_name_team_taken(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.profile_name_team_taken(UUID, TEXT, TEXT) TO anon, authenticated;

-- ============================================================
-- FEAT-003-sales-department: 일일업무보고 취합/상신 + 연간 매출 목표
-- ============================================================

-- 팀 간 보고 라인. 행이 없는 팀은 사장님에게 직접 보고하는 것으로 간주(기본값).
-- 예외만 행으로 추가한다 (예: 영업채산팀 → 영업팀).
CREATE TABLE team_hierarchy (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id),
  team             TEXT NOT NULL,
  reports_to_team  TEXT,
  UNIQUE (tenant_id, team)
);

-- 팀원 개인 일일업무보고. 영업부는 주간 단위로 취합하므로 하루 1건으로 제한하지 않고
-- 자유롭게 여러 건을 작성할 수 있다 (report_date는 "어느 날짜 업무인지" 표시용일 뿐, 유일키 아님).
CREATE TABLE daily_reports (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id),
  author_id         UUID NOT NULL REFERENCES profiles(id),
  team              TEXT NOT NULL,
  report_date       DATE NOT NULL,
  visited_customers TEXT,
  content           TEXT,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);

-- 팀장 종합보고서 (팀원 보고를 취합·재작성한 결과물, 팀원 원본과 별개로 보존)
CREATE TABLE team_daily_reports (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  team          TEXT NOT NULL,
  author_id     UUID NOT NULL REFERENCES profiles(id),
  report_date   DATE NOT NULL,
  content       TEXT,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  submitted_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, team, report_date)
);

-- 연간 매출 목표 (Y-ERP에는 목표/quota 데이터가 없어 자체 관리)
CREATE TABLE sales_targets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  year          INT NOT NULL,
  customer_code TEXT,  -- NULL이면 전체(영업부) 목표
  target_amount NUMERIC NOT NULL,
  UNIQUE (tenant_id, year, customer_code)
);

ALTER TABLE team_hierarchy ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;

-- team_hierarchy: 같은 테넌트는 조회만, 쓰기는 관리자만
CREATE POLICY "team_hierarchy_tenant_select" ON team_hierarchy
  FOR SELECT USING ( tenant_id = public.my_tenant_id() );
CREATE POLICY "team_hierarchy_admin_write" ON team_hierarchy
  FOR ALL USING ( public.is_tenant_admin(tenant_id) ) WITH CHECK ( public.is_tenant_admin(tenant_id) );

-- daily_reports: 본인 글은 본인이 쓰고, 본인 또는 소속팀 팀장/관리자가 조회
CREATE POLICY "daily_reports_self_select" ON daily_reports
  FOR SELECT USING ( author_id = auth.uid() );
CREATE POLICY "daily_reports_leader_select" ON daily_reports
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND p.tenant_id = daily_reports.tenant_id
        AND p.team = daily_reports.team
        AND p.role IN ('leader', 'admin')
    )
  );
CREATE POLICY "daily_reports_self_insert" ON daily_reports
  FOR INSERT WITH CHECK ( author_id = auth.uid() AND tenant_id = public.my_tenant_id() );
CREATE POLICY "daily_reports_self_update" ON daily_reports
  FOR UPDATE USING ( author_id = auth.uid() ) WITH CHECK ( author_id = auth.uid() );
DROP POLICY IF EXISTS "daily_reports_self_delete" ON daily_reports;
CREATE POLICY "daily_reports_self_delete" ON daily_reports
  FOR DELETE USING ( author_id = auth.uid() );

-- team_daily_reports: 작성한 팀장 본인 + 상위 보고 대상 팀장(team_hierarchy 기준)만 조회
CREATE POLICY "team_daily_reports_self_select" ON team_daily_reports
  FOR SELECT USING ( author_id = auth.uid() );
CREATE POLICY "team_daily_reports_upstream_select" ON team_daily_reports
  FOR SELECT USING (
    status = 'submitted'
    AND EXISTS (
      SELECT 1 FROM team_hierarchy th
      JOIN profiles p ON p.id = auth.uid()
      WHERE th.tenant_id = team_daily_reports.tenant_id
        AND th.team = team_daily_reports.team
        AND th.reports_to_team = p.team
        AND p.role IN ('leader', 'admin')
    )
  );
CREATE POLICY "team_daily_reports_self_insert" ON team_daily_reports
  FOR INSERT WITH CHECK ( author_id = auth.uid() AND tenant_id = public.my_tenant_id() );
CREATE POLICY "team_daily_reports_self_update" ON team_daily_reports
  FOR UPDATE USING ( author_id = auth.uid() ) WITH CHECK ( author_id = auth.uid() );
DROP POLICY IF EXISTS "team_daily_reports_self_delete" ON team_daily_reports;
CREATE POLICY "team_daily_reports_self_delete" ON team_daily_reports
  FOR DELETE USING ( author_id = auth.uid() );

-- sales_targets: 같은 테넌트는 조회만, 쓰기는 관리자만
CREATE POLICY "sales_targets_tenant_select" ON sales_targets
  FOR SELECT USING ( tenant_id = public.my_tenant_id() );
CREATE POLICY "sales_targets_admin_write" ON sales_targets
  FOR ALL USING ( public.is_tenant_admin(tenant_id) ) WITH CHECK ( public.is_tenant_admin(tenant_id) );

CREATE INDEX ON daily_reports(tenant_id, team, report_date);
CREATE INDEX ON team_daily_reports(tenant_id, team, report_date);

-- ============================================================
-- FEAT-003-sales-department: 업무일지 첨부파일 (여러 개 첨부 가능)
-- ============================================================

-- 먼저 시도했던 단일 컬럼 방식(attachment_path/attachment_name)은 파일 1개만
-- 붙일 수 있어서 별도 테이블로 교체한다. 이미 실행했다면 아래에서 정리된다.
ALTER TABLE daily_reports
  DROP COLUMN IF EXISTS attachment_path,
  DROP COLUMN IF EXISTS attachment_name;

CREATE TABLE IF NOT EXISTS daily_report_attachments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  report_id   UUID NOT NULL REFERENCES daily_reports(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE daily_report_attachments ENABLE ROW LEVEL SECURITY;

-- 본인 업무일지에 딸린 첨부파일은 본인이 전부(조회/추가/삭제) 관리
DROP POLICY IF EXISTS "daily_report_attachments_self_all" ON daily_report_attachments;
CREATE POLICY "daily_report_attachments_self_all" ON daily_report_attachments
  FOR ALL USING (
    EXISTS (SELECT 1 FROM daily_reports d WHERE d.id = report_id AND d.author_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM daily_reports d WHERE d.id = report_id AND d.author_id = auth.uid())
  );

-- 소속팀 팀장/관리자는 팀원 업무일지의 첨부파일 목록을 조회 가능 (daily_reports_leader_select와 동일 조건)
DROP POLICY IF EXISTS "daily_report_attachments_leader_select" ON daily_report_attachments;
CREATE POLICY "daily_report_attachments_leader_select" ON daily_report_attachments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM daily_reports d
      JOIN profiles p ON p.id = auth.uid()
      WHERE d.id = report_id AND p.tenant_id = d.tenant_id AND p.team = d.team AND p.role IN ('leader', 'admin')
    )
  );

CREATE INDEX IF NOT EXISTS daily_report_attachments_report_id_idx ON daily_report_attachments(report_id);

-- 비공개 버킷: 본인 폴더(auth.uid())에만 업로드/삭제 가능, 로그인한 누구나 조회 가능
-- (실제 접근 가능 여부는 daily_report_attachments 테이블 RLS로 걸러지고,
--  파일 경로 자체도 추측 불가능한 값이라 스토리지 조회 정책은 인증 여부만 확인해도 충분하다)
INSERT INTO storage.buckets (id, name, public)
VALUES ('worklog-attachments', 'worklog-attachments', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "worklog_attachments_insert_own" ON storage.objects;
CREATE POLICY "worklog_attachments_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'worklog-attachments' AND (storage.foldername(name))[1] = auth.uid()::text
  );
DROP POLICY IF EXISTS "worklog_attachments_select_authenticated" ON storage.objects;
CREATE POLICY "worklog_attachments_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'worklog-attachments' AND auth.role() = 'authenticated' );
DROP POLICY IF EXISTS "worklog_attachments_delete_own" ON storage.objects;
CREATE POLICY "worklog_attachments_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'worklog-attachments' AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- FEAT-003-sales-department: 생산의뢰서 (영업채산팀장이 매일 업로드하는 엑셀을 파싱해 보관)
-- ============================================================

CREATE TABLE IF NOT EXISTS production_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  uploaded_by   UUID NOT NULL REFERENCES profiles(id),
  team          TEXT NOT NULL,
  request_date  DATE NOT NULL,
  file_path     TEXT NOT NULL,
  file_name     TEXT NOT NULL,
  items         JSONB NOT NULL,
  sub_items     JSONB NOT NULL DEFAULT '[]'::jsonb,
  totals        JSONB,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE production_requests ENABLE ROW LEVEL SECURITY;

-- 같은 테넌트의 영업채산팀(팀원 포함) + 생산팀(팀원 포함, FEAT-004에서 읽기 전용 조회
-- 권한 추가) + 관리자는 조회 가능
DROP POLICY IF EXISTS "production_requests_team_select" ON production_requests;
CREATE POLICY "production_requests_team_select" ON production_requests
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('영업채산팀', '생산팀'))
    )
  );

-- 업로드는 영업채산팀장(또는 관리자)만
DROP POLICY IF EXISTS "production_requests_leader_insert" ON production_requests;
CREATE POLICY "production_requests_leader_insert" ON production_requests
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND uploaded_by = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '영업채산팀' AND p.role = 'leader')
    )
  );

-- 수정(엑셀 파싱 결과 보정)과 삭제는 영업채산팀장 또는 관리자만
DROP POLICY IF EXISTS "production_requests_uploader_delete" ON production_requests;
DROP POLICY IF EXISTS "production_requests_leader_delete" ON production_requests;
CREATE POLICY "production_requests_leader_delete" ON production_requests
  FOR DELETE USING (
    public.is_tenant_admin(tenant_id)
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '영업채산팀' AND p.role = 'leader')
  );

DROP POLICY IF EXISTS "production_requests_leader_update" ON production_requests;
CREATE POLICY "production_requests_leader_update" ON production_requests
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '영업채산팀' AND p.role = 'leader')
    )
  ) WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '영업채산팀' AND p.role = 'leader')
    )
  );

CREATE INDEX IF NOT EXISTS production_requests_tenant_date_idx ON production_requests(tenant_id, request_date DESC);

INSERT INTO storage.buckets (id, name, public)
VALUES ('production-requests', 'production-requests', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "production_requests_insert_own" ON storage.objects;
CREATE POLICY "production_requests_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'production-requests' AND (storage.foldername(name))[1] = auth.uid()::text
  );
DROP POLICY IF EXISTS "production_requests_select_authenticated" ON storage.objects;
CREATE POLICY "production_requests_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-requests' AND auth.role() = 'authenticated' );
DROP POLICY IF EXISTS "production_requests_delete_own" ON storage.objects;
CREATE POLICY "production_requests_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'production-requests' AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- FEAT-003-sales-department: 종합보고서에 팀원 업무일지 첨부파일을 그대로 연결
-- ============================================================

-- 새 파일을 업로드하는 게 아니라, 팀원이 이미 올려둔 첨부파일(worklog-attachments의
-- 동일 경로)을 종합보고서에서도 참조할 수 있도록 연결만 저장한다.
CREATE TABLE IF NOT EXISTS team_daily_report_attachments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  team_report_id UUID NOT NULL REFERENCES team_daily_reports(id) ON DELETE CASCADE,
  path           TEXT NOT NULL,
  name           TEXT NOT NULL,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE team_daily_report_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_daily_report_attachments_self_all" ON team_daily_report_attachments;
CREATE POLICY "team_daily_report_attachments_self_all" ON team_daily_report_attachments
  FOR ALL USING (
    EXISTS (SELECT 1 FROM team_daily_reports t WHERE t.id = team_report_id AND t.author_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM team_daily_reports t WHERE t.id = team_report_id AND t.author_id = auth.uid())
  );

DROP POLICY IF EXISTS "team_daily_report_attachments_upstream_select" ON team_daily_report_attachments;
CREATE POLICY "team_daily_report_attachments_upstream_select" ON team_daily_report_attachments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM team_daily_reports t
      JOIN team_hierarchy th ON th.tenant_id = t.tenant_id AND th.team = t.team
      JOIN profiles p ON p.id = auth.uid()
      WHERE t.id = team_report_id
        AND t.status = 'submitted'
        AND th.reports_to_team = p.team
        AND p.role IN ('leader', 'admin')
    )
  );

CREATE INDEX IF NOT EXISTS team_daily_report_attachments_report_id_idx
  ON team_daily_report_attachments(team_report_id);

-- ============================================================
-- FEAT-004-production-team: 생산일지 (생산팀이 매월 올리는 공정별 실적 엑셀을 그대로 보관)
-- ============================================================

CREATE TABLE IF NOT EXISTS production_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  uploaded_by   UUID NOT NULL REFERENCES profiles(id),
  team          TEXT NOT NULL,
  period_label  TEXT NOT NULL,
  file_path     TEXT NOT NULL,
  file_name     TEXT NOT NULL,
  sheets        JSONB NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE production_logs ENABLE ROW LEVEL SECURITY;

-- 같은 테넌트의 생산팀(팀원+팀장) + 관리자는 조회 가능
DROP POLICY IF EXISTS "production_logs_team_select" ON production_logs;
CREATE POLICY "production_logs_team_select" ON production_logs
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

-- 업로드는 생산팀 소속이면 팀원/팀장 구분 없이 누구나 + 관리자
DROP POLICY IF EXISTS "production_logs_team_insert" ON production_logs;
CREATE POLICY "production_logs_team_insert" ON production_logs
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND uploaded_by = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

-- 삭제는 본인이 올린 것 또는 관리자만 (수정 기능은 없음 — UPDATE 정책 없음)
DROP POLICY IF EXISTS "production_logs_self_delete" ON production_logs;
CREATE POLICY "production_logs_self_delete" ON production_logs
  FOR DELETE USING (
    uploaded_by = auth.uid() OR public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS production_logs_tenant_period_idx ON production_logs(tenant_id, period_label DESC);

INSERT INTO storage.buckets (id, name, public)
VALUES ('production-logs', 'production-logs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "production_logs_insert_own" ON storage.objects;
CREATE POLICY "production_logs_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'production-logs' AND (storage.foldername(name))[1] = auth.uid()::text
  );
DROP POLICY IF EXISTS "production_logs_select_authenticated" ON storage.objects;
CREATE POLICY "production_logs_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-logs' AND auth.role() = 'authenticated' );
DROP POLICY IF EXISTS "production_logs_delete_own" ON storage.objects;
CREATE POLICY "production_logs_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'production-logs' AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- FEAT-005-password-reset: 관리자 화면의 "전체 사용자" 목록용 RPC
-- ============================================================

-- 관리자가 테넌트 내 전체 사용자(이메일 포함)를 조회할 때 쓴다.
-- 가짜 이메일(@internal.taepyeong.invalid)로 가입한 기존 계정은 email을 NULL로 반환해
-- 화면에서 "미등록"으로 표시할 수 있게 한다. 관리자가 아니면 빈 결과를 반환한다.
CREATE OR REPLACE FUNCTION public.admin_list_users(p_tenant_id UUID)
RETURNS TABLE (id UUID, full_name TEXT, team TEXT, role TEXT, status TEXT, email TEXT, created_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.team, p.role, p.status,
         CASE WHEN au.email LIKE '%@internal.taepyeong.invalid' THEN NULL ELSE au.email END,
         p.created_at
  FROM profiles p
  JOIN auth.users au ON au.id = p.id
  WHERE p.tenant_id = p_tenant_id AND public.is_tenant_admin(p_tenant_id)
  ORDER BY p.full_name;
$$;
REVOKE ALL ON FUNCTION public.admin_list_users(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_users(UUID) TO authenticated;

-- ============================================================
-- FEAT-007-saltfield-team: 염전관리팀 생산량 / 부자재재고현황
-- ============================================================

-- 날짜별로 누적되는 생산량 레코드. 같은 날짜를 포함한 파일을 다시 올리면
-- (tenant_id, record_date) 충돌로 그 날짜만 갱신된다 (정정 업로드 대응).
CREATE TABLE IF NOT EXISTS saltfield_production_records (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL REFERENCES tenants(id),
  record_date               DATE NOT NULL,
  daily_total               INTEGER NOT NULL DEFAULT 0,
  field_data                JSONB NOT NULL,
  weekly_plan               INTEGER,
  weekly_actual             INTEGER,
  plan_ratio                NUMERIC,
  monthly_plan              INTEGER,
  monthly_actual            INTEGER,
  monthly_achievement_rate  NUMERIC,
  monthly_cum_plan          INTEGER,
  monthly_cum_actual        INTEGER,
  monthly_cum_rate          NUMERIC,
  annual_plan               INTEGER,
  annual_actual             INTEGER,
  annual_progress_rate      NUMERIC,
  uploaded_by               UUID NOT NULL REFERENCES profiles(id),
  file_name                 TEXT NOT NULL,
  created_at                TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, record_date)
);
ALTER TABLE saltfield_production_records ENABLE ROW LEVEL SECURITY;

-- 조회는 염전관리팀 전체(팀원+팀장) + 관리자
DROP POLICY IF EXISTS "saltfield_production_team_select" ON saltfield_production_records;
CREATE POLICY "saltfield_production_team_select" ON saltfield_production_records
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

-- 업로드는 팀장 제한 없이 염전관리팀 전체 + 관리자 (기존 생산의뢰서와 다른 점)
DROP POLICY IF EXISTS "saltfield_production_team_insert" ON saltfield_production_records;
CREATE POLICY "saltfield_production_team_insert" ON saltfield_production_records
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND uploaded_by = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

-- 같은 날짜 재업로드 시 갱신 가능 (UPDATE 정책도 동일 조건)
DROP POLICY IF EXISTS "saltfield_production_team_update" ON saltfield_production_records;
CREATE POLICY "saltfield_production_team_update" ON saltfield_production_records
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  ) WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

CREATE INDEX IF NOT EXISTS saltfield_production_tenant_date_idx ON saltfield_production_records(tenant_id, record_date DESC);

-- 부자재재고현황. "최신 파일로 교체" 방식이라 업로드 시 기존 테넌트 행을
-- 전부 지우고 새로 삽입한다 (서버 액션에서 트랜잭션으로 처리).
CREATE TABLE IF NOT EXISTS saltfield_materials (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  month_label   TEXT NOT NULL,
  vendor_name   TEXT NOT NULL,
  item_name     TEXT NOT NULL,
  unit_price    NUMERIC,
  carryover_qty NUMERIC,
  inbound_qty   NUMERIC,
  outbound_qty  NUMERIC,
  stock_qty     NUMERIC,
  stock_value   NUMERIC,
  note          TEXT,
  uploaded_by   UUID NOT NULL REFERENCES profiles(id),
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE saltfield_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "saltfield_materials_team_select" ON saltfield_materials;
CREATE POLICY "saltfield_materials_team_select" ON saltfield_materials
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

DROP POLICY IF EXISTS "saltfield_materials_team_insert" ON saltfield_materials;
CREATE POLICY "saltfield_materials_team_insert" ON saltfield_materials
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND uploaded_by = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

-- "전체 교체" 업로드 시 기존 행 삭제를 위한 정책
DROP POLICY IF EXISTS "saltfield_materials_team_delete" ON saltfield_materials;
CREATE POLICY "saltfield_materials_team_delete" ON saltfield_materials
  FOR DELETE USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

CREATE INDEX IF NOT EXISTS saltfield_materials_tenant_month_idx ON saltfield_materials(tenant_id, month_label);

-- ============================================================
-- FIX-003: 로그인 화면 이름 입력 시 소속팀 자동 매칭
-- ============================================================

-- 이름으로 소속팀 목록만 반환한다(동명이인이면 여러 개). 승인 상태는 반환하지 않아
-- 미승인 계정 존재 여부가 노출되지 않도록 한다 (기존 lookup_auth_email과 동일한 보안 원칙).
CREATE OR REPLACE FUNCTION public.lookup_teams_by_name(p_tenant_id UUID, p_full_name TEXT)
RETURNS TEXT[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(array_agg(team), ARRAY[]::TEXT[])
  FROM profiles
  WHERE tenant_id = p_tenant_id AND full_name = p_full_name;
$$;
REVOKE ALL ON FUNCTION public.lookup_teams_by_name(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_teams_by_name(UUID, TEXT) TO anon, authenticated;

-- ============================================================
-- FEAT-010: 임원실 대시보드 (주간업무보고 / 손익자료)
-- ============================================================

-- 매출 목표(법인별) + 태평소금 생산 목표(천일염/가공염). 관리자가 엑셀로 업로드.
-- 태평염전 생산 목표는 saltfield_production_records에 이미 있어 여기 포함하지 않는다.
CREATE TABLE IF NOT EXISTS executive_targets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  metric        TEXT NOT NULL CHECK (metric IN ('sales', 'production')),
  corp_code     TEXT,      -- metric='sales'일 때 '0460'/'0400'/'0360'/'0440', production이면 NULL(태평소금 고정)
  category      TEXT,      -- metric='production'일 때 '천일염'/'가공염', sales면 NULL
  period_type   TEXT NOT NULL CHECK (period_type IN ('week', 'month')),
  period_key    TEXT NOT NULL,  -- week: 주 시작일(월요일, YYYY-MM-DD) / month: 'YYYY-MM'
  target_value  NUMERIC NOT NULL,
  uploaded_by   UUID REFERENCES profiles(id),
  file_name     TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  -- corp_code/category가 metric에 따라 NULL일 수 있는데(sales는 category NULL, production은
  -- corp_code NULL), 일반 UNIQUE는 NULL끼리 "다르다"고 봐서 업로드할 때마다 기존 값을
  -- 덮어쓰지 못하고 계속 새 행이 쌓이는 문제가 있었다(FIX-016) — NULLS NOT DISTINCT로
  -- NULL도 같은 값으로 취급해 정상적으로 upsert 충돌을 잡도록 한다.
  UNIQUE NULLS NOT DISTINCT (tenant_id, metric, corp_code, category, period_type, period_key)
);
ALTER TABLE executive_targets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "executive_targets_select" ON executive_targets;
CREATE POLICY "executive_targets_select" ON executive_targets
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

-- 입력/수정은 관리자만 (전략기획실 직원은 admin role이 아니므로 관리자가 대리 업로드)
DROP POLICY IF EXISTS "executive_targets_admin_insert" ON executive_targets;
CREATE POLICY "executive_targets_admin_insert" ON executive_targets
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_targets_admin_update" ON executive_targets;
CREATE POLICY "executive_targets_admin_update" ON executive_targets
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_targets_lookup_idx
  ON executive_targets(tenant_id, metric, period_type, period_key);

-- 주간업무보고에 대한 임원 코멘트
CREATE TABLE IF NOT EXISTS executive_weekly_comments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id),
  week_start_date  DATE NOT NULL,
  author_id        UUID NOT NULL REFERENCES profiles(id),
  body             TEXT NOT NULL,
  created_at       TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE executive_weekly_comments ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실/전략기획실/관리자 (전략기획실이 피드백을 확인할 수 있어야 함)
DROP POLICY IF EXISTS "executive_weekly_comments_select" ON executive_weekly_comments;
CREATE POLICY "executive_weekly_comments_select" ON executive_weekly_comments
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('임원실', '전략기획실'))
    )
  );

-- 작성은 임원실 계정만 (관리자는 view-as로 임원실 대리 작성 가능)
DROP POLICY IF EXISTS "executive_weekly_comments_insert" ON executive_weekly_comments;
CREATE POLICY "executive_weekly_comments_insert" ON executive_weekly_comments
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND author_id = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

CREATE INDEX IF NOT EXISTS executive_weekly_comments_week_idx
  ON executive_weekly_comments(tenant_id, week_start_date);

-- 회계팀 확정 손익 (관리자 엑셀 업로드). Y-ERP 자동집계("전산")와 나란히 비교 표시하기 위한 것으로,
-- 둘이 정확히 일치하지 않는 게 정상이다 (회계팀이 관리하는 사업장별 원가배분 워크북과
-- 시스템 집계가 원래도 차이가 남 — 03-decisions.md 참고).
CREATE TABLE IF NOT EXISTS executive_pl_confirmed (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL REFERENCES tenants(id),
  corp_code               TEXT NOT NULL,   -- '0460'/'0400'/'0360' (박물관 제외)
  year_month              TEXT NOT NULL,   -- 'YYYY-MM'
  revenue                 NUMERIC,
  cogs                    NUMERIC,
  sga                     NUMERIC,
  non_operating_income    NUMERIC,
  non_operating_expense   NUMERIC,
  uploaded_by             UUID REFERENCES profiles(id),
  file_name               TEXT,
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, corp_code, year_month)
);
ALTER TABLE executive_pl_confirmed ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "executive_pl_confirmed_select" ON executive_pl_confirmed;
CREATE POLICY "executive_pl_confirmed_select" ON executive_pl_confirmed
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_pl_confirmed_admin_insert" ON executive_pl_confirmed;
CREATE POLICY "executive_pl_confirmed_admin_insert" ON executive_pl_confirmed
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_pl_confirmed_admin_update" ON executive_pl_confirmed;
CREATE POLICY "executive_pl_confirmed_admin_update" ON executive_pl_confirmed
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_pl_confirmed_lookup_idx
  ON executive_pl_confirmed(tenant_id, corp_code, year_month);

-- 섬들채 부문별(업장별) 확정 손익. 사용자가 참고자료로 준 "섬들채_1-8월_월별업장별_손익_수식.xlsx"의
-- 업장별 시트(01_소금가게~06_힐링카라반) 구조를 그대로 업로드받기 위한 테이블.
-- executive_pl_confirmed(법인 합계)과 별개로, 손익자료 화면에서 법인 합계 아래 부문별 상세로 보여준다.
CREATE TABLE IF NOT EXISTS executive_pl_business_unit (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL REFERENCES tenants(id),
  corp_code               TEXT NOT NULL,   -- '0360'(섬들채) 고정
  business_unit           TEXT NOT NULL,   -- '소금가게'/'쇼핑몰'/'소금항카페'/'힐링스파'/'아이스크림'/'힐링카라반'
  year_month              TEXT NOT NULL,   -- 'YYYY-MM'
  revenue                 NUMERIC,
  cogs                    NUMERIC,
  sga                     NUMERIC,
  non_operating_income    NUMERIC,
  non_operating_expense   NUMERIC,
  uploaded_by             UUID REFERENCES profiles(id),
  file_name               TEXT,
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, corp_code, business_unit, year_month)
);
ALTER TABLE executive_pl_business_unit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "executive_pl_business_unit_select" ON executive_pl_business_unit;
CREATE POLICY "executive_pl_business_unit_select" ON executive_pl_business_unit
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_pl_business_unit_admin_insert" ON executive_pl_business_unit;
CREATE POLICY "executive_pl_business_unit_admin_insert" ON executive_pl_business_unit
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_pl_business_unit_admin_update" ON executive_pl_business_unit;
CREATE POLICY "executive_pl_business_unit_admin_update" ON executive_pl_business_unit
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_pl_business_unit_lookup_idx
  ON executive_pl_business_unit(tenant_id, corp_code, year_month);

-- ============================================================
-- FEAT-011-production-material-inventory: 원재료,반제품 현황(생산)
-- ============================================================

-- 생산팀이 수기 관리하는 "원재료 및 반제품 입출고현황" 엑셀을 업로드하면 그대로 조회할 수
-- 있게 저장한다. snapshot_date는 파일명이 아니라 엑셀 제목행에 적힌 실제 기준일을 파싱해서
-- 쓴다(파일명은 "9월"처럼 월 단위라 하루 단위 이력 관리에 부정확함). 수정 기능은 없어
-- UPDATE 정책도 없다 — 값이 틀리면 원본 엑셀을 고쳐 재업로드한다(생산일지와 동일한 방식).
CREATE TABLE IF NOT EXISTS production_material_inventories (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  uploaded_by    UUID NOT NULL REFERENCES profiles(id),
  team           TEXT NOT NULL,
  snapshot_date  DATE NOT NULL,
  file_path      TEXT NOT NULL,
  file_name      TEXT NOT NULL,
  raw_materials  JSONB NOT NULL,
  semi_finished  JSONB NOT NULL,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE production_material_inventories ENABLE ROW LEVEL SECURITY;

-- 같은 테넌트의 생산팀(팀원+팀장) + 관리자는 조회 가능
DROP POLICY IF EXISTS "production_material_inventories_team_select" ON production_material_inventories;
CREATE POLICY "production_material_inventories_team_select" ON production_material_inventories
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

-- 업로드는 생산팀 소속이면 팀원/팀장 구분 없이 누구나 + 관리자
DROP POLICY IF EXISTS "production_material_inventories_team_insert" ON production_material_inventories;
CREATE POLICY "production_material_inventories_team_insert" ON production_material_inventories
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND uploaded_by = auth.uid()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

-- 삭제는 본인이 올린 것 또는 관리자만 (수정 기능은 없음 — UPDATE 정책 없음)
DROP POLICY IF EXISTS "production_material_inventories_self_delete" ON production_material_inventories;
CREATE POLICY "production_material_inventories_self_delete" ON production_material_inventories
  FOR DELETE USING (
    uploaded_by = auth.uid() OR public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS production_material_inventories_tenant_date_idx
  ON production_material_inventories(tenant_id, snapshot_date DESC);

INSERT INTO storage.buckets (id, name, public)
VALUES ('production-material-inventory', 'production-material-inventory', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "production_material_inventory_insert_own" ON storage.objects;
CREATE POLICY "production_material_inventory_insert_own" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'production-material-inventory' AND (storage.foldername(name))[1] = auth.uid()::text
  );
DROP POLICY IF EXISTS "production_material_inventory_select_authenticated" ON storage.objects;
CREATE POLICY "production_material_inventory_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-material-inventory' AND auth.role() = 'authenticated' );
DROP POLICY IF EXISTS "production_material_inventory_delete_own" ON storage.objects;
CREATE POLICY "production_material_inventory_delete_own" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'production-material-inventory' AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================
-- FEAT-012-per-user-menu-permissions: 개인별 게시판(메뉴) 권한 부여
-- ============================================================

-- 팀 규칙으로는 원래 안 보이는 메뉴를 관리자가 특정 사람에게만 "추가로" 열어줄 때 쓴다.
-- 부여=행 추가, 회수=행 삭제 방식이라(불리언 컬럼 대신) 새 메뉴가 생겨도 마이그레이션이
-- 필요 없고, 이 테이블에 없으면 그냥 기존 팀 규칙대로 동작한다 — 팀 규칙보다 우선해서
-- 메뉴를 숨기는 용도는 아니라 UPDATE 정책도 없다.
CREATE TABLE IF NOT EXISTS user_menu_grants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  menu_href   TEXT NOT NULL,
  granted_by  UUID NOT NULL REFERENCES profiles(id),
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, user_id, menu_href)
);
ALTER TABLE user_menu_grants ENABLE ROW LEVEL SECURITY;

-- 본인 것 조회(사이드바 렌더링/페이지 가드에서 자기 자신에게 필요) + 관리자는 전체 조회
DROP POLICY IF EXISTS "user_menu_grants_self_or_admin_select" ON user_menu_grants;
CREATE POLICY "user_menu_grants_self_or_admin_select" ON user_menu_grants
  FOR SELECT USING (
    user_id = auth.uid() OR public.is_tenant_admin(tenant_id)
  );

-- 부여/회수는 관리자만
DROP POLICY IF EXISTS "user_menu_grants_admin_insert" ON user_menu_grants;
CREATE POLICY "user_menu_grants_admin_insert" ON user_menu_grants
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id) AND granted_by = auth.uid()
  );

DROP POLICY IF EXISTS "user_menu_grants_admin_delete" ON user_menu_grants;
CREATE POLICY "user_menu_grants_admin_delete" ON user_menu_grants
  FOR DELETE USING ( public.is_tenant_admin(tenant_id) );

CREATE INDEX IF NOT EXISTS user_menu_grants_user_idx ON user_menu_grants(user_id);

-- ============================================================
-- FEAT-013-executive-targets-workbook: 매출/생산 목표 워크북 반영
-- ============================================================

-- 섬들채 업장별(+전체+박물관) 매출목표·실적 스냅샷. Y-ERP 실시간 집계로는 업장 구분이
-- 안 되고(거래처명 체계가 업장과 안 맞음) 주간업무보고 워크북에만 정확한 수치가 있어,
-- 섬들채 업장별(6개 실제 업장 — 박물관은 별도 법인이라 executive_targets에서 다룸) 매출목표.
-- 워크북의 일자별 블록은 "보고서를 실제로 만든 날"에만 값이 채워져 있는 성긴 표라(매일 채워지는
-- 게 아님), 업로드할 때 채워진 행을 전부 스캔해서 주(월요일 기준)/월 단위로 나온 값을 그
-- 기간의 목표로 그대로 저장한다 — 그래서 워크북 한 번 업로드로 그 안에 있던 과거 모든
-- 주/월의 목표가 한꺼번에 채워진다(executive_targets와 동일한 period_type/period_key 방식).
CREATE TABLE IF NOT EXISTS executive_seomdeulchae_unit_target (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  business_unit  TEXT NOT NULL,
  period_type    TEXT NOT NULL CHECK (period_type IN ('week', 'month')),
  period_key     TEXT NOT NULL,  -- week: 주 시작일(월요일, YYYY-MM-DD) / month: 'YYYY-MM'
  target_value   NUMERIC NOT NULL,
  uploaded_by    UUID REFERENCES profiles(id),
  file_name      TEXT,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, business_unit, period_type, period_key)
);
ALTER TABLE executive_seomdeulchae_unit_target ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실 + 관리자 (executive_targets와 동일한 팀 조건)
DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

-- 입력/수정/삭제는 관리자만
DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_admin_insert" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_admin_insert" ON executive_seomdeulchae_unit_target
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_admin_update" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_admin_update" ON executive_seomdeulchae_unit_target
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_admin_delete" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_admin_delete" ON executive_seomdeulchae_unit_target
  FOR DELETE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_seomdeulchae_unit_target_lookup_idx
  ON executive_seomdeulchae_unit_target(tenant_id, business_unit, period_type, period_key);

-- 섬들채(POS) 원시 판매 데이터를 그대로 저장한다. "일자별(상품별)" 내보내기를 업로드하면
-- 상품 단위로 이미 하루치가 집계돼 있어(같은 날짜·업장·상품코드가 한 행), 그 조합을
-- UNIQUE로 두고 upsert해서 겹치는 기간을 다시 올려도 중복되지 않게 한다. 주간업무보고
-- 6페이지의 업장별 실적은 이 원본 데이터에서 그때그때 주간/월누적으로 집계해서 보여준다
-- (목표처럼 스냅샷을 미리 계산해 저장하지 않음 — Y-ERP 기반 다른 페이지들과 같은 방식).
CREATE TABLE IF NOT EXISTS executive_seomdeulchae_sales_raw (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id),
  sale_date         DATE NOT NULL,
  corp_code         TEXT NOT NULL,   -- '0360'(섬들채) 또는 '0440'(박물관)
  business_unit     TEXT NOT NULL,   -- 매핑된 표준 업장명
  product_code      TEXT NOT NULL,
  product_name      TEXT,
  qty               NUMERIC,
  gross_amount      NUMERIC,
  discount_amount   NUMERIC,
  net_amount        NUMERIC NOT NULL,
  uploaded_by       UUID REFERENCES profiles(id),
  file_name         TEXT,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, sale_date, business_unit, product_code)
);
ALTER TABLE executive_seomdeulchae_sales_raw ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실 + 관리자 + 이 화면(매출업로드)을 개인 부여받은 사람(본인이 올린 걸 확인할 수 있게)
DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_select" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_select" ON executive_seomdeulchae_sales_raw
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR EXISTS (
        SELECT 1 FROM user_menu_grants g
        WHERE g.tenant_id = tenant_id AND g.user_id = auth.uid() AND g.menu_href = '/executive/sales-upload'
      )
    )
  );

-- 입력은 관리자 + 이 화면을 개인 부여받은 사람만
DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_insert" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_insert" ON executive_seomdeulchae_sales_raw
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (
        SELECT 1 FROM user_menu_grants g
        WHERE g.tenant_id = tenant_id AND g.user_id = auth.uid() AND g.menu_href = '/executive/sales-upload'
      )
    )
  );

-- 겹치는 기간 재업로드 시 upsert(같은 날짜·업장·상품코드는 갱신)라 UPDATE도 같은 대상에게 허용
DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_update" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_update" ON executive_seomdeulchae_sales_raw
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (
        SELECT 1 FROM user_menu_grants g
        WHERE g.tenant_id = tenant_id AND g.user_id = auth.uid() AND g.menu_href = '/executive/sales-upload'
      )
    )
  ) WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (
        SELECT 1 FROM user_menu_grants g
        WHERE g.tenant_id = tenant_id AND g.user_id = auth.uid() AND g.menu_href = '/executive/sales-upload'
      )
    )
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_admin_delete" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_admin_delete" ON executive_seomdeulchae_sales_raw
  FOR DELETE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_seomdeulchae_sales_raw_lookup_idx
  ON executive_seomdeulchae_sales_raw(tenant_id, business_unit, sale_date);

-- 태평염전 일별 매출실적. Y-ERP 반영이 실제보다 늦어(사용자 확인) 당장은 믿을 수 없어서,
-- "주간_월간_업무보고" 워크북의 매출-태평염전1 탭 F열(일자별 매출실적)을 그대로 저장해
-- 조회 시점에 주간/월누적으로 합산한다 — Y-ERP 데이터가 나중에 따라잡으면 다시 Y-ERP로
-- 돌리면 되므로, 없는 기간(과거)은 executive-report.ts에서 Y-ERP 값으로 대체한다.
CREATE TABLE IF NOT EXISTS executive_taepyeong_yeomjeon_sales_daily (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  sale_date     DATE NOT NULL,
  amount        NUMERIC NOT NULL,
  uploaded_by   UUID REFERENCES profiles(id),
  file_name     TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, sale_date)
);
ALTER TABLE executive_taepyeong_yeomjeon_sales_daily ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실 + 관리자 (executive_targets와 동일한 팀 조건)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

-- 입력/수정/삭제는 관리자만 (매출목표관리 워크북 업로드 액션이 처리)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_admin_insert" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_admin_insert" ON executive_taepyeong_yeomjeon_sales_daily
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_admin_update" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_admin_update" ON executive_taepyeong_yeomjeon_sales_daily
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_admin_delete" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_admin_delete" ON executive_taepyeong_yeomjeon_sales_daily
  FOR DELETE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

CREATE INDEX IF NOT EXISTS executive_taepyeong_yeomjeon_sales_daily_lookup_idx
  ON executive_taepyeong_yeomjeon_sales_daily(tenant_id, sale_date);

-- 태평염전 생산실적 스냅샷("생산-염전" 탭을 그대로 옮긴 PPT 페이지). 이 시트의 월별 실적
-- 매트릭스 + 공구별(1공구/3공구) 실적표는 "최근 업로드 시점 기준" 스냅샷이라(과거 특정
-- 주로 거슬러 올라가는 값이 아님) tenant_id 하나당 최신 값 한 건만 유지한다(테넌트당 1행,
-- 업로드할 때마다 통째로 덮어씀). 표 구조가 복잡해 JSONB로 그대로 저장한다.
CREATE TABLE IF NOT EXISTS executive_taepyeong_yeomjeon_production_snapshot (
  tenant_id     UUID PRIMARY KEY REFERENCES tenants(id),
  as_of_date    DATE NOT NULL,
  snapshot      JSONB NOT NULL,
  uploaded_by   UUID REFERENCES profiles(id),
  file_name     TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE executive_taepyeong_yeomjeon_production_snapshot ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실 + 관리자 (executive_targets와 동일한 팀 조건)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

-- 입력/수정/삭제는 관리자만 (매출목표관리 워크북 업로드 액션이 처리)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_admin_insert" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_admin_insert" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_admin_update" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_admin_update" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_admin_delete" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_admin_delete" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR DELETE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

-- 태평염전 판매처별 실적 스냅샷("매출-태평염전2" 탭을 그대로 옮긴 PPT "■ 판매처별 실적"
-- 표). 생산실적 스냅샷과 동일하게 "최근 업로드 시점 기준" 값이라 tenant_id당 1행만 유지한다.
CREATE TABLE IF NOT EXISTS executive_taepyeong_yeomjeon_sales_breakdown_snapshot (
  tenant_id     UUID PRIMARY KEY REFERENCES tenants(id),
  snapshot      JSONB NOT NULL,
  uploaded_by   UUID REFERENCES profiles(id),
  file_name     TEXT,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE executive_taepyeong_yeomjeon_sales_breakdown_snapshot ENABLE ROW LEVEL SECURITY;

-- 조회는 임원실 + 관리자 (executive_targets와 동일한 팀 조건)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

-- 입력/수정/삭제는 관리자만 (매출목표관리 워크북 업로드 액션이 처리)
DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_insert" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_insert" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_update" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_update" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  ) WITH CHECK (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_delete" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_admin_delete" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR DELETE USING (
    tenant_id = public.my_tenant_id() AND public.is_tenant_admin(tenant_id)
  );

-- ============================================================
-- FIX-019-data-access-permissions: 가입 권한상승 차단 / 미승인 계정 차단 / 개인별 메뉴 권한을 DB에도 반영
-- (운영 적용은 features/FIX-019-data-access-permissions/migration.sql을 한 번에 실행)
-- ============================================================

-- 1) 승인된 계정만 "테넌트 소속"으로 인정한다.
-- 그동안은 가입만 하고 승인 전인 계정도 my_tenant_id()가 값을 돌려줘서, 예를 들어
-- "임원실"로 가입만 해도 승인 전에 손익자료 테이블을 읽을 수 있었다. 이 함수를 쓰는
-- 모든 정책(대부분의 조회 정책)이 이제 승인된 계정에만 적용된다.
-- 같은 이유로 승인 전 계정은 profiles 테이블도 읽을 수 없게 되는데(정책들이 profiles를
-- 서브쿼리로 확인하는 곳이 많아, 승인 전 계정이 자기 행을 볼 수 있으면 그 확인들이 통과됨),
-- 승인 대기 화면에 필요한 본인 정보는 아래 my_profile() RPC로만 조회한다.
CREATE OR REPLACE FUNCTION public.my_tenant_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tenant_id FROM profiles WHERE id = auth.uid() AND status = 'approved';
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'admin' AND status = 'approved' AND tenant_id = p_tenant_id
  );
$$;

-- 승인 대기 화면(/pending)용: 본인 프로필의 표시용 4개 항목만 돌려준다.
CREATE OR REPLACE FUNCTION public.my_profile()
RETURNS TABLE (full_name TEXT, team TEXT, role TEXT, status TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.full_name, p.team, p.role, p.status FROM profiles p WHERE p.id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_profile() TO authenticated;

-- 2) 가입 시 스스로 관리자/승인됨으로 등록하는 것을 막는다.
-- 기존 정책은 "본인 ID인지"만 확인해서, 가입 화면을 거치지 않고 DB에 직접 요청하면
-- role='admin', status='approved'로 프로필을 만들 수 있었다.
DROP POLICY IF EXISTS "profiles_self_insert" ON profiles;
CREATE POLICY "profiles_self_insert" ON profiles
  FOR INSERT
  WITH CHECK (
    id = auth.uid()
    AND status = 'pending'
    AND role IN ('member', 'leader', 'ceo')
    AND approved_by IS NULL
    AND approved_at IS NULL
  );

-- 3) 관리자가 "게시판 권한"으로 개인별 추가 허용한 메뉴를 DB 조회 정책에도 반영한다.
-- 그동안은 메뉴/페이지만 열리고, 정책이 팀만 확인해서 화면에 데이터가 비어 보였다.
CREATE OR REPLACE FUNCTION public.has_menu_grant(p_href TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_menu_grants g
    WHERE g.user_id = auth.uid() AND g.menu_href = p_href AND g.tenant_id = public.my_tenant_id()
  );
$$;
REVOKE ALL ON FUNCTION public.has_menu_grant(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_menu_grant(TEXT) TO authenticated;

DROP POLICY IF EXISTS "production_logs_team_select" ON production_logs;
CREATE POLICY "production_logs_team_select" ON production_logs
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
      OR public.has_menu_grant('/production-logs')
    )
  );

DROP POLICY IF EXISTS "production_requests_team_select" ON production_requests;
CREATE POLICY "production_requests_team_select" ON production_requests
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('영업채산팀', '생산팀'))
      OR public.has_menu_grant('/production-requests')
    )
  );

DROP POLICY IF EXISTS "production_material_inventories_team_select" ON production_material_inventories;
CREATE POLICY "production_material_inventories_team_select" ON production_material_inventories
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
      OR public.has_menu_grant('/production-material-inventory')
    )
  );

-- 주간업무보고 3페이지(태평염전 생산)도 이 테이블을 읽으므로 임원실과 주간업무보고 권한자도 조회 허용
-- (그동안은 임원실 계정이 보고서를 열어도 이 부분이 비어 있었다).
DROP POLICY IF EXISTS "saltfield_production_team_select" ON saltfield_production_records;
CREATE POLICY "saltfield_production_team_select" ON saltfield_production_records
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('염전관리팀', '임원실'))
      OR public.has_menu_grant('/saltfield-production')
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "saltfield_materials_team_select" ON saltfield_materials;
CREATE POLICY "saltfield_materials_team_select" ON saltfield_materials
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
      OR public.has_menu_grant('/saltfield-inventory')
    )
  );

DROP POLICY IF EXISTS "executive_targets_select" ON executive_targets;
CREATE POLICY "executive_targets_select" ON executive_targets
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "executive_weekly_comments_select" ON executive_weekly_comments;
CREATE POLICY "executive_weekly_comments_select" ON executive_weekly_comments
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('임원실', '전략기획실'))
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "executive_pl_confirmed_select" ON executive_pl_confirmed;
CREATE POLICY "executive_pl_confirmed_select" ON executive_pl_confirmed
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/pl')
    )
  );

DROP POLICY IF EXISTS "executive_pl_business_unit_select" ON executive_pl_business_unit;
CREATE POLICY "executive_pl_business_unit_select" ON executive_pl_business_unit
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/pl')
    )
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/report')
    )
  );

-- 섬들채 원시 매출: 기존 정책의 서브쿼리가 "g.tenant_id = tenant_id"로 자기 자신과 비교하고 있어
-- 테넌트 확인이 실제로는 안 되고 있었다 — 같은 의미를 has_menu_grant()로 바꿔 정리한다.
DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_select" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_select" ON executive_seomdeulchae_sales_raw
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/sales-upload')
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_insert" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_insert" ON executive_seomdeulchae_sales_raw
  FOR INSERT WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (public.is_tenant_admin(tenant_id) OR public.has_menu_grant('/executive/sales-upload'))
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_sales_raw_update" ON executive_seomdeulchae_sales_raw;
CREATE POLICY "executive_seomdeulchae_sales_raw_update" ON executive_seomdeulchae_sales_raw
  FOR UPDATE USING (
    tenant_id = public.my_tenant_id()
    AND (public.is_tenant_admin(tenant_id) OR public.has_menu_grant('/executive/sales-upload'))
  ) WITH CHECK (
    tenant_id = public.my_tenant_id()
    AND (public.is_tenant_admin(tenant_id) OR public.has_menu_grant('/executive/sales-upload'))
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/report')
    )
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
      OR public.has_menu_grant('/executive/report')
    )
  );

-- 4) 스토리지 파일 조회도 승인된 계정만 (팀별 제한은 별도 작업 — 이번 범위는 미승인 차단까지)
DROP POLICY IF EXISTS "worklog_attachments_select_authenticated" ON storage.objects;
CREATE POLICY "worklog_attachments_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'worklog-attachments' AND public.my_tenant_id() IS NOT NULL );
DROP POLICY IF EXISTS "production_requests_select_authenticated" ON storage.objects;
CREATE POLICY "production_requests_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-requests' AND public.my_tenant_id() IS NOT NULL );
DROP POLICY IF EXISTS "production_logs_select_authenticated" ON storage.objects;
CREATE POLICY "production_logs_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-logs' AND public.my_tenant_id() IS NOT NULL );
DROP POLICY IF EXISTS "production_material_inventory_select_authenticated" ON storage.objects;
CREATE POLICY "production_material_inventory_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-material-inventory' AND public.my_tenant_id() IS NOT NULL );

-- ============================================================
-- FEAT-019-board: 전사 공지 / 전사 알림 / 부서 게시판
-- ============================================================
-- 새 테이블 4개, 함수 4개, 파일 보관함 1개를 추가한다. 기존 테이블과 자료는 바꾸지 않는다.
-- 전체가 하나의 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다.


-- 승인된 본인의 부서/직급 (정책에서 사용)
CREATE OR REPLACE FUNCTION public.my_team()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT team FROM profiles WHERE id = auth.uid() AND status = 'approved'; $$;

CREATE OR REPLACE FUNCTION public.my_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT role FROM profiles WHERE id = auth.uid() AND status = 'approved'; $$;

REVOKE ALL ON FUNCTION public.my_team() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_team() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_role() TO authenticated;

CREATE TABLE IF NOT EXISTS board_posts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  board       TEXT NOT NULL CHECK (board IN ('notice', 'news', 'team')),
  team        TEXT, -- 부서 게시판 글일 때만: 글이 속한 부서
  author_id   UUID REFERENCES profiles(id) ON DELETE SET NULL, -- 퇴사 등으로 계정을 지워도 글은 남긴다
  author_name TEXT NOT NULL,
  author_team TEXT,
  title       TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  content     TEXT NOT NULL CHECK (char_length(content) <= 300000),
  pinned      BOOLEAN NOT NULL DEFAULT FALSE,
  view_count  INTEGER NOT NULL DEFAULT 0, -- 읽은 사람 수
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ,
  CHECK ((board = 'team') = (team IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS board_posts_list_idx ON board_posts (tenant_id, board, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS board_comments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id),
  post_id     UUID NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  author_id   UUID REFERENCES profiles(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  author_team TEXT,
  body        TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS board_comments_post_idx ON board_comments (post_id, created_at);

CREATE TABLE IF NOT EXISTS board_attachments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  post_id    UUID NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  path       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 255),
  size       BIGINT NOT NULL CHECK (size >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS board_attachments_post_idx ON board_attachments (post_id);

CREATE TABLE IF NOT EXISTS board_reads (
  post_id   UUID NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  user_id   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  read_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

ALTER TABLE board_posts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_comments    ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE board_reads       ENABLE ROW LEVEL SECURITY;

-- 작성자, 부서, 조회수, 작성일은 요청자가 정할 수 없게 입력 가능한 컬럼을 제한하고 아래 트리거가 채운다.
REVOKE ALL ON board_posts, board_comments, board_attachments, board_reads FROM anon, authenticated;
GRANT SELECT, DELETE ON board_posts, board_comments, board_attachments TO authenticated;
GRANT SELECT ON board_reads TO authenticated;
GRANT INSERT (board, title, content, pinned) ON board_posts TO authenticated;
GRANT UPDATE (title, content, pinned) ON board_posts TO authenticated;
GRANT INSERT (post_id, body) ON board_comments TO authenticated;
GRANT INSERT (post_id, path, name, size) ON board_attachments TO authenticated;

CREATE OR REPLACE FUNCTION public.board_fill_author()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE p profiles%ROWTYPE;
BEGIN
  SELECT * INTO p FROM profiles WHERE id = auth.uid() AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION '승인된 계정만 작성할 수 있습니다.' USING ERRCODE = '42501'; END IF;
  NEW.tenant_id := p.tenant_id;
  IF TG_TABLE_NAME <> 'board_attachments' THEN
    NEW.author_id := p.id;
    NEW.author_name := COALESCE(p.full_name, '이름 없음');
    NEW.author_team := p.team;
  END IF;
  IF TG_TABLE_NAME = 'board_posts' THEN
    NEW.team := CASE WHEN NEW.board = 'team' THEN p.team END;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.board_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public
AS $$ BEGIN NEW.updated_at := NOW(); RETURN NEW; END $$;

REVOKE ALL ON FUNCTION public.board_fill_author() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.board_touch_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS board_posts_fill ON board_posts;
CREATE TRIGGER board_posts_fill BEFORE INSERT ON board_posts FOR EACH ROW EXECUTE FUNCTION public.board_fill_author();
DROP TRIGGER IF EXISTS board_comments_fill ON board_comments;
CREATE TRIGGER board_comments_fill BEFORE INSERT ON board_comments FOR EACH ROW EXECUTE FUNCTION public.board_fill_author();
DROP TRIGGER IF EXISTS board_attachments_fill ON board_attachments;
CREATE TRIGGER board_attachments_fill BEFORE INSERT ON board_attachments FOR EACH ROW EXECUTE FUNCTION public.board_fill_author();
DROP TRIGGER IF EXISTS board_posts_touch ON board_posts;
CREATE TRIGGER board_posts_touch BEFORE UPDATE OF title, content ON board_posts
  FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.content IS DISTINCT FROM NEW.content)
  EXECUTE FUNCTION public.board_touch_updated_at();

-- 글: 전사 게시판은 전 직원, 부서 게시판은 그 부서와 관리자만 읽는다.
DROP POLICY IF EXISTS "board_posts_select" ON board_posts;
CREATE POLICY "board_posts_select" ON board_posts FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (board <> 'team' OR team = public.my_team() OR author_id = auth.uid() OR public.is_tenant_admin(tenant_id))
);
-- 공지는 관리자·대표·팀장, 알림은 전 직원, 부서 게시판은 부서원이 쓴다. 상단 고정은 관리자·대표·팀장만.
DROP POLICY IF EXISTS "board_posts_insert" ON board_posts;
CREATE POLICY "board_posts_insert" ON board_posts FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (board <> 'notice' OR public.my_role() IN ('admin', 'ceo', 'leader'))
  AND (board <> 'team' OR team = public.my_team())
  AND (NOT pinned OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "board_posts_update" ON board_posts;
CREATE POLICY "board_posts_update" ON board_posts FOR UPDATE USING (
  tenant_id = public.my_tenant_id() AND author_id = auth.uid()
) WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (NOT pinned OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "board_posts_delete" ON board_posts;
CREATE POLICY "board_posts_delete" ON board_posts FOR DELETE USING (
  tenant_id = public.my_tenant_id() AND (author_id = auth.uid() OR public.is_tenant_admin(tenant_id))
);

-- 댓글과 첨부: 볼 수 있는 글에 딸린 것만 (board_posts의 조회 정책이 서브쿼리에 그대로 적용된다)
DROP POLICY IF EXISTS "board_comments_select" ON board_comments;
CREATE POLICY "board_comments_select" ON board_comments FOR SELECT USING (
  EXISTS (SELECT 1 FROM board_posts p WHERE p.id = post_id)
);
DROP POLICY IF EXISTS "board_comments_insert" ON board_comments;
CREATE POLICY "board_comments_insert" ON board_comments FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND EXISTS (SELECT 1 FROM board_posts p WHERE p.id = post_id)
);
DROP POLICY IF EXISTS "board_comments_delete" ON board_comments;
CREATE POLICY "board_comments_delete" ON board_comments FOR DELETE USING (
  tenant_id = public.my_tenant_id() AND (author_id = auth.uid() OR public.is_tenant_admin(tenant_id))
);

DROP POLICY IF EXISTS "board_attachments_select" ON board_attachments;
CREATE POLICY "board_attachments_select" ON board_attachments FOR SELECT USING (
  EXISTS (SELECT 1 FROM board_posts p WHERE p.id = post_id)
);
-- 본인 글에 본인 폴더의 파일만 붙일 수 있다 (남의 파일 경로를 붙여 열람 권한을 얻는 것을 막는다)
DROP POLICY IF EXISTS "board_attachments_insert" ON board_attachments;
CREATE POLICY "board_attachments_insert" ON board_attachments FOR INSERT WITH CHECK (
  split_part(path, '/', 1) = auth.uid()::text
  AND EXISTS (SELECT 1 FROM board_posts p WHERE p.id = post_id AND p.author_id = auth.uid())
);
DROP POLICY IF EXISTS "board_attachments_delete" ON board_attachments;
CREATE POLICY "board_attachments_delete" ON board_attachments FOR DELETE USING (
  EXISTS (SELECT 1 FROM board_posts p WHERE p.id = post_id AND p.author_id = auth.uid())
);

DROP POLICY IF EXISTS "board_reads_self_select" ON board_reads;
CREATE POLICY "board_reads_self_select" ON board_reads FOR SELECT USING (user_id = auth.uid());

-- 글을 열었을 때 한 사람당 한 번만 조회수를 올린다. 볼 수 없는 글이면 아무 일도 하지 않는다.
CREATE OR REPLACE FUNCTION public.mark_board_post_read(p_post_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO board_reads (post_id, user_id, tenant_id)
  SELECT p.id, auth.uid(), p.tenant_id FROM board_posts p
  WHERE p.id = p_post_id
    AND p.tenant_id = public.my_tenant_id()
    AND (p.board <> 'team' OR p.team = public.my_team() OR p.author_id = auth.uid() OR public.is_tenant_admin(p.tenant_id))
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    UPDATE board_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.mark_board_post_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_board_post_read(UUID) TO authenticated;

-- 첨부파일 보관함 (비공개, 파일당 20MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('board-attachments', 'board-attachments', FALSE, 20971520)
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 20971520;

DROP POLICY IF EXISTS "board_attachments_file_insert" ON storage.objects;
CREATE POLICY "board_attachments_file_insert" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'board-attachments'
  AND public.my_tenant_id() IS NOT NULL
  AND (storage.foldername(name))[1] = auth.uid()::text
);
-- 본인이 올린 파일, 볼 수 있는 글에 붙은 파일, 관리자(같은 회사)만 내려받는다.
DROP POLICY IF EXISTS "board_attachments_file_select" ON storage.objects;
CREATE POLICY "board_attachments_file_select" ON storage.objects FOR SELECT USING (
  bucket_id = 'board-attachments'
  AND public.my_tenant_id() IS NOT NULL
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR EXISTS (SELECT 1 FROM public.board_attachments a WHERE a.path = objects.name)
    OR (public.my_role() = 'admin' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = (storage.foldername(objects.name))[1]))
  )
);
DROP POLICY IF EXISTS "board_attachments_file_delete" ON storage.objects;
CREATE POLICY "board_attachments_file_delete" ON storage.objects FOR DELETE USING (
  bucket_id = 'board-attachments'
  AND public.my_tenant_id() IS NOT NULL
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR (public.my_role() = 'admin' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = (storage.foldername(objects.name))[1]))
  )
);

-- ============================================================
-- FEAT-021-private-notifications: 비공개 글 / 그룹웨어 종 알림
-- ============================================================
-- 게시글 테이블에 항목 2개, 알림 테이블 1개를 추가하고 게시글 조회 규칙에 비공개 조건을 더한다.
-- 기존 글은 모두 공개로 유지된다. 전체가 하나의 트랜잭션이다.


ALTER TABLE board_posts ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE board_posts ADD COLUMN IF NOT EXISTS notify     BOOLEAN NOT NULL DEFAULT TRUE; -- 등록할 때 알림을 보낼지
GRANT INSERT (is_private, notify) ON board_posts TO authenticated;
GRANT UPDATE (is_private) ON board_posts TO authenticated;

-- 비공개 글은 작성자와 관리자만 읽는다. 댓글, 첨부, 본문 사진은 글의 조회 규칙을 따르므로 함께 가려진다.
DROP POLICY IF EXISTS "board_posts_select" ON board_posts;
CREATE POLICY "board_posts_select" ON board_posts FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (
    author_id = auth.uid()
    OR public.is_tenant_admin(tenant_id)
    OR (NOT is_private AND (board <> 'team' OR team = public.my_team()))
  )
);

CREATE TABLE IF NOT EXISTS notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('post', 'comment')),
  post_id    UUID NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_post_idx ON notifications (post_id);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notifications FROM anon, authenticated;
GRANT SELECT ON notifications TO authenticated;
GRANT UPDATE (read_at) ON notifications TO authenticated;

DROP POLICY IF EXISTS "notifications_self_select" ON notifications;
CREATE POLICY "notifications_self_select" ON notifications FOR SELECT USING (
  user_id = auth.uid() AND tenant_id = public.my_tenant_id()
);
DROP POLICY IF EXISTS "notifications_self_update" ON notifications;
CREATE POLICY "notifications_self_update" ON notifications FOR UPDATE USING (
  user_id = auth.uid() AND tenant_id = public.my_tenant_id()
) WITH CHECK (user_id = auth.uid());

-- 새 글: 읽을 수 있는 직원에게 알린다(작성자 제외, 비공개 글 제외). 글 제목은 저장하지 않고 볼 때마다 글에서 읽는다.
CREATE OR REPLACE FUNCTION public.board_notify_post()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM notifications WHERE tenant_id = NEW.tenant_id AND created_at < NOW() - INTERVAL '90 days';
  IF NEW.notify AND NOT NEW.is_private THEN
    INSERT INTO notifications (tenant_id, user_id, kind, post_id, actor_name)
    SELECT NEW.tenant_id, p.id, 'post', NEW.id, NEW.author_name
    FROM profiles p
    WHERE p.tenant_id = NEW.tenant_id AND p.status = 'approved' AND p.id <> NEW.author_id
      AND (NEW.board <> 'team' OR p.team = NEW.team);
  END IF;
  RETURN NULL;
END $$;

-- 새 댓글: 글 작성자와 그 글에 댓글을 단 사람에게 알린다(본인 제외). 비공개 글이면 작성자와 관리자에게만.
CREATE OR REPLACE FUNCTION public.board_notify_comment()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO notifications (tenant_id, user_id, kind, post_id, actor_name)
  SELECT DISTINCT NEW.tenant_id, p.id, 'comment', NEW.post_id, NEW.author_name
  FROM board_posts b
  JOIN profiles p ON p.tenant_id = b.tenant_id AND p.status = 'approved'
  WHERE b.id = NEW.post_id
    AND p.id <> NEW.author_id
    AND (p.id = b.author_id OR EXISTS (SELECT 1 FROM board_comments c WHERE c.post_id = b.id AND c.author_id = p.id))
    AND (NOT b.is_private OR p.id = b.author_id OR p.role = 'admin');
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.board_notify_post() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.board_notify_comment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS board_posts_notify ON board_posts;
CREATE TRIGGER board_posts_notify AFTER INSERT ON board_posts FOR EACH ROW EXECUTE FUNCTION public.board_notify_post();
DROP TRIGGER IF EXISTS board_comments_notify ON board_comments;
CREATE TRIGGER board_comments_notify AFTER INSERT ON board_comments FOR EACH ROW EXECUTE FUNCTION public.board_notify_comment();

-- 글을 열면 조회수를 올리고, 그 글의 내 알림을 읽음으로 바꾼다. 비공개 조건을 반영한다.
CREATE OR REPLACE FUNCTION public.mark_board_post_read(p_post_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO board_reads (post_id, user_id, tenant_id)
  SELECT p.id, auth.uid(), p.tenant_id FROM board_posts p
  WHERE p.id = p_post_id
    AND p.tenant_id = public.my_tenant_id()
    AND (
      p.author_id = auth.uid()
      OR public.is_tenant_admin(p.tenant_id)
      OR (NOT p.is_private AND (p.board <> 'team' OR p.team = public.my_team()))
    )
  ON CONFLICT DO NOTHING;
  IF FOUND THEN
    UPDATE board_posts SET view_count = view_count + 1 WHERE id = p_post_id;
  END IF;
  UPDATE notifications SET read_at = NOW() WHERE post_id = p_post_id AND user_id = auth.uid() AND read_at IS NULL;
END $$;

-- ============================================================
-- FEAT-023-calendar: 캘린더 일정 / 참석자 / 일정 알림
-- ============================================================
-- 새 테이블 2개(일정, 참석자)를 만들고, 알림 테이블이 일정도 가리킬 수 있게 항목 1개를 더한다.
-- 기존 게시글, 알림 자료는 바뀌지 않는다. 전체가 하나의 트랜잭션이다.

-- 날짜와 시각은 한국 시각 그대로 저장한다(시간대 변환 없음). 시각이 비어 있으면 종일 일정이다.
CREATE TABLE IF NOT EXISTS calendar_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id),
  scope        TEXT NOT NULL CHECK (scope IN ('personal', 'team', 'company')),
  team         TEXT, -- 부서 일정일 때만: 일정이 속한 부서
  author_id    UUID REFERENCES profiles(id) ON DELETE SET NULL,
  author_name  TEXT NOT NULL,
  title        TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  place        TEXT NOT NULL DEFAULT '' CHECK (char_length(place) <= 200),
  content      TEXT NOT NULL DEFAULT '' CHECK (char_length(content) <= 5000),
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  start_time   TIME,
  end_time     TIME,
  repeat       TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none', 'daily', 'weekly', 'monthly', 'yearly')),
  repeat_until DATE,
  last_date    DATE GENERATED ALWAYS AS (CASE WHEN repeat = 'none' THEN end_date ELSE repeat_until + (end_date - start_date) END) STORED,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ,
  CHECK ((scope = 'team') = (team IS NOT NULL)),
  CHECK (start_date >= DATE '2000-01-01' AND end_date BETWEEN start_date AND start_date + 366),
  CHECK ((start_time IS NULL) = (end_time IS NULL)),
  CHECK (start_time IS NULL OR end_date > start_date OR end_time >= start_time),
  CHECK ((repeat = 'none') = (repeat_until IS NULL)),
  CHECK (repeat_until IS NULL OR repeat_until BETWEEN start_date AND start_date + 1830), -- 약 5년
  -- 반복 간격보다 긴 일정은 자기 자신과 겹치므로 막는다
  CHECK (end_date - start_date < CASE repeat WHEN 'daily' THEN 1 WHEN 'weekly' THEN 7 WHEN 'monthly' THEN 28 ELSE 367 END)
);
CREATE INDEX IF NOT EXISTS calendar_events_range_idx ON calendar_events (tenant_id, start_date, last_date);

CREATE TABLE IF NOT EXISTS calendar_attendees (
  event_id   UUID NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES tenants(id),
  user_name  TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS calendar_attendees_user_idx ON calendar_attendees (user_id);

ALTER TABLE calendar_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_attendees ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON calendar_events, calendar_attendees FROM anon, authenticated;
GRANT SELECT, DELETE ON calendar_events, calendar_attendees TO authenticated;
GRANT INSERT (scope, title, place, content, start_date, end_date, start_time, end_time, repeat, repeat_until) ON calendar_events TO authenticated;
GRANT UPDATE (scope, title, place, content, start_date, end_date, start_time, end_time, repeat, repeat_until) ON calendar_events TO authenticated;
GRANT INSERT (event_id, user_id) ON calendar_attendees TO authenticated;

-- 작성자, 회사, 부서는 로그인한 계정에서 채운다.
CREATE OR REPLACE FUNCTION public.calendar_fill_event()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE p profiles%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();
    IF NEW.scope = OLD.scope THEN RETURN NEW; END IF;
  END IF;
  SELECT * INTO p FROM profiles WHERE id = auth.uid() AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION '승인된 계정만 작성할 수 있습니다.' USING ERRCODE = '42501'; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.tenant_id := p.tenant_id;
    NEW.author_id := p.id;
    NEW.author_name := COALESCE(p.full_name, '이름 없음');
  END IF;
  NEW.team := CASE WHEN NEW.scope = 'team' THEN p.team END;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.calendar_fill_attendee()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  SELECT p.tenant_id, COALESCE(p.full_name, '이름 없음') INTO NEW.tenant_id, NEW.user_name
  FROM profiles p JOIN calendar_events e ON e.tenant_id = p.tenant_id
  WHERE p.id = NEW.user_id AND p.status = 'approved' AND e.id = NEW.event_id;
  IF NOT FOUND THEN RAISE EXCEPTION '참석자로 넣을 수 없는 계정입니다.' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;

-- 일정 규칙과 참석자 규칙이 서로를 끝없이 부르지 않도록, 참석 여부는 이 함수로만 확인한다.
CREATE OR REPLACE FUNCTION public.calendar_is_attendee(p_event_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM calendar_attendees WHERE event_id = p_event_id AND user_id = auth.uid()); $$;

REVOKE ALL ON FUNCTION public.calendar_fill_event() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_fill_attendee() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_is_attendee(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.calendar_is_attendee(UUID) TO authenticated;

DROP TRIGGER IF EXISTS calendar_events_fill ON calendar_events;
CREATE TRIGGER calendar_events_fill BEFORE INSERT OR UPDATE ON calendar_events FOR EACH ROW EXECUTE FUNCTION public.calendar_fill_event();
DROP TRIGGER IF EXISTS calendar_attendees_fill ON calendar_attendees;
CREATE TRIGGER calendar_attendees_fill BEFORE INSERT ON calendar_attendees FOR EACH ROW EXECUTE FUNCTION public.calendar_fill_attendee();

-- 개인 일정은 작성자와 참석자만 본다(관리자도 볼 수 없다). 부서 일정은 같은 부서와 관리자, 전사 일정은 모두 본다.
DROP POLICY IF EXISTS "calendar_events_select" ON calendar_events;
CREATE POLICY "calendar_events_select" ON calendar_events FOR SELECT USING (
  tenant_id = public.my_tenant_id()
  AND (
    author_id = auth.uid()
    OR scope = 'company'
    OR (scope = 'team' AND (team = public.my_team() OR public.is_tenant_admin(tenant_id)))
    OR public.calendar_is_attendee(id)
  )
);
DROP POLICY IF EXISTS "calendar_events_insert" ON calendar_events;
CREATE POLICY "calendar_events_insert" ON calendar_events FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (scope <> 'company' OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "calendar_events_update" ON calendar_events;
CREATE POLICY "calendar_events_update" ON calendar_events FOR UPDATE USING (
  tenant_id = public.my_tenant_id() AND author_id = auth.uid()
) WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND author_id = auth.uid()
  AND (scope <> 'company' OR public.my_role() IN ('admin', 'ceo', 'leader'))
);
DROP POLICY IF EXISTS "calendar_events_delete" ON calendar_events;
CREATE POLICY "calendar_events_delete" ON calendar_events FOR DELETE USING (
  tenant_id = public.my_tenant_id()
  AND (author_id = auth.uid() OR (scope <> 'personal' AND public.is_tenant_admin(tenant_id)))
);

DROP POLICY IF EXISTS "calendar_attendees_select" ON calendar_attendees;
CREATE POLICY "calendar_attendees_select" ON calendar_attendees FOR SELECT USING (
  EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id)
);
DROP POLICY IF EXISTS "calendar_attendees_insert" ON calendar_attendees;
CREATE POLICY "calendar_attendees_insert" ON calendar_attendees FOR INSERT WITH CHECK (
  tenant_id = public.my_tenant_id()
  AND EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id AND e.author_id = auth.uid())
);
-- 작성자가 빼거나, 참석자 본인이 빠질 수 있다.
DROP POLICY IF EXISTS "calendar_attendees_delete" ON calendar_attendees;
CREATE POLICY "calendar_attendees_delete" ON calendar_attendees FOR DELETE USING (
  tenant_id = public.my_tenant_id()
  AND (user_id = auth.uid() OR EXISTS (SELECT 1 FROM calendar_events e WHERE e.id = event_id AND e.author_id = auth.uid()))
);

-- 알림: 글 또는 일정 중 하나를 가리킨다.
ALTER TABLE notifications ALTER COLUMN post_id DROP NOT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES calendar_events(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS notifications_event_idx ON notifications (event_id);
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN ('post', 'comment', 'event', 'event_change'));
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_target_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_target_check CHECK (
  CASE WHEN kind IN ('post', 'comment') THEN post_id IS NOT NULL AND event_id IS NULL ELSE event_id IS NOT NULL AND post_id IS NULL END
);

-- 참석자로 들어가면 알린다. 날짜, 시각, 장소가 바뀌면 참석자에게 다시 알린다.
CREATE OR REPLACE FUNCTION public.calendar_notify_attendee()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO notifications (tenant_id, user_id, kind, event_id, actor_name)
  SELECT NEW.tenant_id, NEW.user_id, 'event', e.id, e.author_name
  FROM calendar_events e WHERE e.id = NEW.event_id AND e.author_id IS DISTINCT FROM NEW.user_id;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.calendar_notify_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  DELETE FROM notifications WHERE event_id = NEW.id AND kind = 'event_change' AND read_at IS NULL;
  INSERT INTO notifications (tenant_id, user_id, kind, event_id, actor_name)
  SELECT NEW.tenant_id, a.user_id, 'event_change', NEW.id, NEW.author_name
  FROM calendar_attendees a WHERE a.event_id = NEW.id AND a.user_id IS DISTINCT FROM NEW.author_id;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.calendar_notify_attendee() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.calendar_notify_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS calendar_attendees_notify ON calendar_attendees;
CREATE TRIGGER calendar_attendees_notify AFTER INSERT ON calendar_attendees FOR EACH ROW EXECUTE FUNCTION public.calendar_notify_attendee();
DROP TRIGGER IF EXISTS calendar_events_notify ON calendar_events;
CREATE TRIGGER calendar_events_notify AFTER UPDATE ON calendar_events FOR EACH ROW
  WHEN ((OLD.start_date, OLD.end_date, OLD.start_time, OLD.end_time, OLD.place, OLD.repeat, OLD.repeat_until)
    IS DISTINCT FROM (NEW.start_date, NEW.end_date, NEW.start_time, NEW.end_time, NEW.place, NEW.repeat, NEW.repeat_until))
  EXECUTE FUNCTION public.calendar_notify_change();

-- ============================================================
-- FEAT-025-memo: 개인 메모장
-- ============================================================
-- 새 테이블 1개. 본인 메모만 읽고 쓸 수 있다(관리자 포함 다른 사람은 볼 수 없다). 기존 자료는 바뀌지 않는다.

CREATE TABLE IF NOT EXISTS memos (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL DEFAULT public.my_tenant_id() REFERENCES tenants(id),
  user_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES profiles(id) ON DELETE CASCADE,
  content    TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 20000), -- 서식 포함. 글자 수 2,000자 제한은 화면에서 확인
  color      TEXT NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'pink', 'green', 'blue', 'purple', 'gray')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS memos_user_idx ON memos (user_id, updated_at DESC);

ALTER TABLE memos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON memos FROM anon, authenticated;
GRANT SELECT, DELETE ON memos TO authenticated;
GRANT INSERT (content, color) ON memos TO authenticated;
GRANT UPDATE (content, color) ON memos TO authenticated;

DROP TRIGGER IF EXISTS memos_touch ON memos;
CREATE TRIGGER memos_touch BEFORE UPDATE ON memos FOR EACH ROW EXECUTE FUNCTION public.board_touch_updated_at();

DROP POLICY IF EXISTS "memos_self" ON memos;
CREATE POLICY "memos_self" ON memos FOR ALL
  USING (user_id = auth.uid() AND tenant_id = public.my_tenant_id())
  WITH CHECK (user_id = auth.uid() AND tenant_id = public.my_tenant_id());
