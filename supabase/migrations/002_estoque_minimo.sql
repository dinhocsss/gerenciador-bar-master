-- ============================================================================
-- AMARELO — Migração 002: Aviso de Estoque Mínimo em public.produtos
-- Aditiva, idempotente e 100% compatível com o APK v1 já instalado.
-- ============================================================================

BEGIN;

ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS estoque_minimo INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'produtos_estoque_minimo_check'
      AND conrelid = 'public.produtos'::regclass
  ) THEN
    ALTER TABLE public.produtos
      ADD CONSTRAINT produtos_estoque_minimo_check CHECK (estoque_minimo >= 0);
  END IF;
END $$;

COMMIT;
