-- ADR-351 (P2): add `finance` to `public.membership_role` for external
-- administration / gestoría access (money + fiscal across the workspace,
-- without diffusion, internal threads, riders or workspace admin rights).
--
-- Kept in its own migration file so PostgreSQL commits the new enum value
-- before `20261217230000_collective_company_model.sql` references it in
-- functions and RLS policies.
--
-- Rollback note: PostgreSQL cannot drop a single enum value without recreating
-- the type; leaving an unused value in `membership_role` is harmless if the
-- follow-up migration is rolled back.

ALTER TYPE public.membership_role ADD VALUE IF NOT EXISTS 'finance';
