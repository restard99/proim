-- FIX-019 되돌리기: 적용 직전(2026-12-22) 정책과 함수로 복원한다. 가입 권한상승 문제도 함께 되살아나므로 비상시에만 사용.
BEGIN;

CREATE OR REPLACE FUNCTION public.my_tenant_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT tenant_id FROM profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role = 'admin' AND tenant_id = p_tenant_id
  );
$$;

DROP POLICY IF EXISTS "profiles_self_insert" ON profiles;
CREATE POLICY "profiles_self_insert" ON profiles
  FOR INSERT
  WITH CHECK ( id = auth.uid() );

DROP POLICY IF EXISTS "production_logs_team_select" ON production_logs;
CREATE POLICY "production_logs_team_select" ON production_logs
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

DROP POLICY IF EXISTS "production_requests_team_select" ON production_requests;
CREATE POLICY "production_requests_team_select" ON production_requests
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('영업채산팀', '생산팀'))
    )
  );

DROP POLICY IF EXISTS "production_material_inventories_team_select" ON production_material_inventories;
CREATE POLICY "production_material_inventories_team_select" ON production_material_inventories
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '생산팀')
    )
  );

DROP POLICY IF EXISTS "saltfield_production_team_select" ON saltfield_production_records;
CREATE POLICY "saltfield_production_team_select" ON saltfield_production_records
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

DROP POLICY IF EXISTS "saltfield_materials_team_select" ON saltfield_materials;
CREATE POLICY "saltfield_materials_team_select" ON saltfield_materials
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '염전관리팀')
    )
  );

DROP POLICY IF EXISTS "executive_targets_select" ON executive_targets;
CREATE POLICY "executive_targets_select" ON executive_targets
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_weekly_comments_select" ON executive_weekly_comments;
CREATE POLICY "executive_weekly_comments_select" ON executive_weekly_comments
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team IN ('임원실', '전략기획실'))
    )
  );

DROP POLICY IF EXISTS "executive_pl_confirmed_select" ON executive_pl_confirmed;
CREATE POLICY "executive_pl_confirmed_select" ON executive_pl_confirmed
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_pl_business_unit_select" ON executive_pl_business_unit;
CREATE POLICY "executive_pl_business_unit_select" ON executive_pl_business_unit
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target;
CREATE POLICY "executive_seomdeulchae_unit_target_select" ON executive_seomdeulchae_unit_target
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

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

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_daily_select" ON executive_taepyeong_yeomjeon_sales_daily
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_production_snapshot_select" ON executive_taepyeong_yeomjeon_production_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot;
CREATE POLICY "executive_taepyeong_yeomjeon_sales_breakdown_snapshot_select" ON executive_taepyeong_yeomjeon_sales_breakdown_snapshot
  FOR SELECT USING (
    tenant_id = public.my_tenant_id()
    AND (
      public.is_tenant_admin(tenant_id)
      OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.team = '임원실')
    )
  );

DROP POLICY IF EXISTS "worklog_attachments_select_authenticated" ON storage.objects;
CREATE POLICY "worklog_attachments_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'worklog-attachments' AND auth.role() = 'authenticated' );

DROP POLICY IF EXISTS "production_requests_select_authenticated" ON storage.objects;
CREATE POLICY "production_requests_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-requests' AND auth.role() = 'authenticated' );

DROP POLICY IF EXISTS "production_logs_select_authenticated" ON storage.objects;
CREATE POLICY "production_logs_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-logs' AND auth.role() = 'authenticated' );

DROP POLICY IF EXISTS "production_material_inventory_select_authenticated" ON storage.objects;
CREATE POLICY "production_material_inventory_select_authenticated" ON storage.objects
  FOR SELECT USING ( bucket_id = 'production-material-inventory' AND auth.role() = 'authenticated' );

DROP FUNCTION IF EXISTS public.has_menu_grant(TEXT);
-- my_profile()은 새 승인 대기 화면이 쓰므로 남겨 둔다.
COMMIT;
