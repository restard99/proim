-- FEAT-025 되돌리기. 저장된 메모가 있으면 함께 사라지므로 멈춘다.
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM memos) THEN RAISE EXCEPTION '저장된 메모가 있습니다. 먼저 백업하고 비운 뒤 다시 실행하세요.'; END IF;
END $$;
DROP TABLE IF EXISTS memos;
COMMIT;
