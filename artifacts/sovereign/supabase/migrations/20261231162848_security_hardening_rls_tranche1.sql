-- Tranche 1: enforce intended visibility, manager-link authority, owner-scoped avatars.
-- profiles: remove blanket reads; keep profiles_select (own OR is_public OR active manager)
drop policy if exists "Users can read all profiles" on public.profiles;
drop policy if exists "Anyone authenticated can read profiles" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

-- manager_links: creation only via service-role edge functions (redeem flow)
drop policy if exists "manager_links_insert_involved" on public.manager_links;
drop policy if exists "Users can read their own links" on public.manager_links;
drop policy if exists "manager_links_update_involved" on public.manager_links;
alter table public.manager_links alter column status set default 'pending';
alter table public.manager_links add constraint manager_links_status_check check (status is null or status in ('pending','active','revoked'));
alter table public.manager_links add constraint manager_links_not_self check (celebrity_id is null or manager_id is null or celebrity_id <> manager_id);
create policy manager_links_update_revoke_only on public.manager_links for update to public
  using (((auth.uid() = manager_id) or (auth.uid() = celebrity_id)) and (status = 'active'))
  with check (((auth.uid() = manager_id) or (auth.uid() = celebrity_id)) and (status = 'revoked'));
create or replace function public.enforce_manager_link_transition() returns trigger language plpgsql security definer set search_path = '' as $$ begin if auth.role() = 'service_role' or auth.uid() is null then return NEW; end if; if NEW.manager_id is distinct from OLD.manager_id or NEW.celebrity_id is distinct from OLD.celebrity_id then raise exception 'manager_id and celebrity_id are immutable'; end if; if NEW.status is distinct from OLD.status then if OLD.status = 'active' and NEW.status = 'revoked' and auth.uid() in (OLD.manager_id, OLD.celebrity_id) then return NEW; end if; raise exception 'manager link status transition not allowed'; end if; return NEW; end; $$;
drop trigger if exists manager_links_enforce_transition on public.manager_links;
create trigger manager_links_enforce_transition before update on public.manager_links for each row execute function public.enforce_manager_link_transition();

-- manager_activity_log: involved parties may read; writes remain service-role only
create policy manager_activity_log_select_involved on public.manager_activity_log for select to public using ((auth.uid() = celebrity_id) or (auth.uid() = manager_id));

-- push_subscriptions: allow owner updates (upsert/endpoint rotation)
create policy push_subscriptions_update on public.push_subscriptions for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));

-- deal_cards: drop exact/narrower duplicates (broader policies remain effective)
drop policy if exists "Users can insert deals" on public.deal_cards;
drop policy if exists "Users can read deals they are involved in" on public.deal_cards;
drop policy if exists "Users can update deals" on public.deal_cards;

-- manager_invitations: drop exact duplicates
drop policy if exists "Users can insert invitations" on public.manager_invitations;
drop policy if exists "Users can read their own invitations" on public.manager_invitations;

-- messages: one clear insert rule with the same effective access; drop narrower select duplicate
drop policy if exists "Allow insert deal-related messages" on public.messages;
drop policy if exists "Allow managers to insert messages on behalf of celebrities" on public.messages;
create policy messages_insert_sender_or_active_manager on public.messages for insert to public
  with check ((auth.uid() = sender_id) or exists (select 1 from public.manager_links ml where ml.manager_id = auth.uid() and ml.celebrity_id = messages.sender_id and ml.status = 'active'));
drop policy if exists "Users can read messages sent to them" on public.messages;

-- avatars storage: owner-folder scoped write/delete (legacy `${uid}-...` root pattern kept until frontend is unified)
drop policy if exists "authenticated upload avatars" on storage.objects;
drop policy if exists "authenticated update avatars" on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated with check ((bucket_id = 'avatars') and (((storage.foldername(name))[1] = auth.uid()::text) or (name like (auth.uid()::text || '-%'))));
create policy avatars_update_own on storage.objects for update to authenticated using ((bucket_id = 'avatars') and (((storage.foldername(name))[1] = auth.uid()::text) or (name like (auth.uid()::text || '-%')))) with check ((bucket_id = 'avatars') and (((storage.foldername(name))[1] = auth.uid()::text) or (name like (auth.uid()::text || '-%'))));
create policy avatars_delete_own on storage.objects for delete to authenticated using ((bucket_id = 'avatars') and (((storage.foldername(name))[1] = auth.uid()::text) or (name like (auth.uid()::text || '-%'))));
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif'] where id = 'avatars';
