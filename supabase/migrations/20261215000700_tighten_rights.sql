-- =====================================================================
-- IUSF 2027 — Remove default rights that nobody needs
-- Supabase gives signed-in users every right on each new table, and
-- PostgreSQL lets everyone call each new function. For the tables and
-- functions of 20261213000600 part of that was left in place. Row Level
-- Security and the API already kept it from being used; this file leaves
-- only the rights that the website needs.
-- =====================================================================

revoke all on public.admin_roles, public.admin_permissions, public.role_permissions from authenticated;
grant select on public.admin_roles, public.admin_permissions, public.role_permissions to authenticated;
grant insert, update, delete on public.admin_roles, public.role_permissions to authenticated;

-- Trigger functions: started by their triggers, never called directly.
revoke execute on function
  private.guard_settings(),
  private.audit_settings(),
  private.guard_admin_roles(),
  private.audit_admin_roles(),
  private.guard_role_permissions(),
  private.audit_admin_users()
from public;
