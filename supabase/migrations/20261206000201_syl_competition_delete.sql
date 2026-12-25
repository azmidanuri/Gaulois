-- Allow authorised Gaulois staff to permanently delete an SYL competition.
-- Existing ON DELETE CASCADE foreign keys remove its standings and fixtures/results.

drop policy if exists "syl_competitions_staff_delete" on public.syl_competitions;
create policy "syl_competitions_staff_delete" on public.syl_competitions
for delete to authenticated
using (public.is_ga_syl_staff());

grant delete on public.syl_competitions to authenticated;
