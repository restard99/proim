-- ============================================================
-- FIX-019-data-access-permissions: 가입 권한상승 차단 / 미승인 계정 차단 / 개인별 메뉴 권한을 DB에도 반영
-- ============================================================
-- 한 번에 실행하는 스크립트다. 전체가 하나의 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다.

BEGIN;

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

COMMIT;
