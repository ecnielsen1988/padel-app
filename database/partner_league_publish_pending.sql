-- Run after partner_league_draft.sql. Safe to run again.
begin;

create or replace function public.publish_partner_league_pools(p_actor uuid, p_tournament uuid, p_elo jsonb, p_version integer, p_include_pending boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  deadline date;
  draft jsonb;
  draft_version integer;
  team_ids uuid[];
begin
  if not exists (select 1 from public.profiles where id = p_actor and rolle = 'admin') then
    raise exception using errcode = '42501', message = 'Kun admin kan offentliggøre puljer.';
  end if;
  select closes_on into deadline from public.partner_tournaments where id = p_tournament for update;
  if not found or deadline >= timezone('Europe/Copenhagen', now())::date then
    raise exception using errcode = '22023', message = 'Puljerne kan offentliggøres efter tilmeldingsfristen.';
  end if;
  if public.partner_league_is_published(p_tournament) then return; end if;

  perform 1 from public.partner_registrations where tournament_id = p_tournament order by id for update;
  select pools, version into draft, draft_version
    from public.partner_league_drafts where tournament_id = p_tournament;
  if p_version is distinct from coalesce(draft_version, 0) then
    raise exception using errcode = '40001', message = 'Kladden er ændret i en anden fane. Genindlæs siden, før du offentliggør.';
  end if;
  select array(select team.id::uuid from jsonb_array_elements(draft) pool
    cross join lateral jsonb_array_elements_text(pool->'teams') team(id)) into team_ids;
  if exists (
    select 1 from public.partner_registrations
    where tournament_id = p_tournament and status = 'paid' and not (id = any(team_ids))
  ) then
    raise exception using errcode = '22023', message = 'Placér alle betalte par i puljerne.';
  end if;

  if p_include_pending is not true and exists (
    select 1 from public.partner_registrations
    where tournament_id = p_tournament and status = 'pending' and id = any(team_ids)
  ) then
    raise exception using errcode = '22023', message = 'Nogle par i puljerne afventer betaling. Vælg at medtage dem, eller flyt dem ud af puljerne.';
  end if;

  if not exists (
    select 1 from public.partner_registrations
    where tournament_id = p_tournament and id = any(team_ids)
      and (status = 'paid' or (p_include_pending is true and status = 'pending'))
  ) then
    raise exception using errcode = '22023', message = 'Der er ingen par at offentliggøre.';
  end if;

  if exists (
    select 1 from public.partner_registrations r
    join public.profiles a on a.id = r.payer_id
    join public.profiles b on b.id = r.partner_id
    where r.tournament_id = p_tournament and r.id = any(team_ids)
      and (r.status = 'paid' or (p_include_pending is true and r.status = 'pending'))
      and (jsonb_typeof(p_elo->btrim(a.visningsnavn)) is distinct from 'number'
        or jsonb_typeof(p_elo->btrim(b.visningsnavn)) is distinct from 'number')
  ) then
    raise exception using errcode = '22023', message = 'Der mangler ranglistepoint for mindst én tilmeldt spiller.';
  end if;

  with ordered_pools as (
    select pool, pool->>'division' as division,
      row_number() over (partition by pool->>'division' order by position)::integer as number
    from jsonb_array_elements(draft) with ordinality as item(pool, position)
  ), assigned as (
    select r.id, p.division, p.number,
      (p_elo->>btrim(a.visningsnavn))::numeric + (p_elo->>btrim(b.visningsnavn))::numeric as points
    from ordered_pools p
    cross join lateral jsonb_array_elements_text(p.pool->'teams') as team(id)
    join public.partner_registrations r on r.id = team.id::uuid and r.tournament_id = p_tournament
      and (r.status = 'paid' or (p_include_pending is true and r.status = 'pending'))
    join public.profiles a on a.id = r.payer_id
    join public.profiles b on b.id = r.partner_id
  ), pools as (
    insert into public.partner_league_pools(tournament_id, division, number)
      select distinct p_tournament, division, number from assigned
      returning id, division, number
  )
  insert into public.partner_league_pool_teams(pool_id, tournament_id, division, registration_id, seed_points)
    select pools.id, p_tournament, assigned.division, assigned.id, assigned.points
    from assigned join pools using (division, number);

  insert into public.player_matches(created_by, players, league_pool_id, league_team_a, league_team_b)
    select p_actor, array[a.payer_id, a.partner_id, b.payer_id, b.partner_id], first.pool_id, a.id, b.id
    from public.partner_league_pool_teams first
    join public.partner_league_pool_teams second on second.pool_id = first.pool_id and first.registration_id < second.registration_id
    join public.partner_registrations a on a.id = first.registration_id
    join public.partner_registrations b on b.id = second.registration_id
    where first.tournament_id = p_tournament;
end;
$$;


-- Existing callers retain the default payment requirement.
create or replace function public.publish_partner_league_pools(
  p_actor uuid, p_tournament uuid, p_elo jsonb, p_version integer
)
returns void language sql security definer set search_path = '' as $$
  select public.publish_partner_league_pools(p_actor, p_tournament, p_elo, p_version, false);
$$;

revoke all on function public.publish_partner_league_pools(uuid, uuid, jsonb, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.publish_partner_league_pools(uuid, uuid, jsonb, integer, boolean)
  to service_role;
notify pgrst, 'reload schema';
commit;
