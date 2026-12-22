-- ============================================================
-- FEAT-019-board: 전사 공지 / 전사 알림 / 부서 게시판
-- ============================================================
-- 새 테이블 4개, 함수 4개, 파일 보관함 1개를 추가한다. 기존 테이블과 자료는 바꾸지 않는다.
-- 전체가 하나의 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않는다.

BEGIN;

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

COMMIT;
