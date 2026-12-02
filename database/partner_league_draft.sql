-- Run after partner_league_manual_payment.sql and partner_league_cancel_registration.sql.
begin;

create table if not exists public.partner_league_drafts (
  tournament_id uuid primary key references public.partner_tournaments(id),
  version integer not null,
  pools jsonb not null
);

alter table public.partner_league_drafts enable row level security;
revoke all on public.partner_league_drafts from public, anon, authenticated;

create or replace function public.partner_league_is_published(p_tournament uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.partner_league_pools where tournament_id = p_tournament);
$$;

create or replace function public.partner_league_roster(p_actor uuid, p_tournament uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_actor and rolle = 'admin') then
    raise exception using errcode = '42501', message = 'Kun admin har adgang.';
  end if;
  return jsonb_build_object(
    'closes_on', (select closes_on from public.partner_tournaments where id = p_tournament),
    'pools_published', public.partner_league_is_published(p_tournament),
    'draft', coalesce((
      select jsonb_build_object('version', version, 'pools', pools)
      from public.partner_league_drafts where tournament_id = p_tournament
    ), '{"version":0,"pools":[]}'::jsonb),
    'registrations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'division', r.division, 'status', r.status, 'created_at', r.created_at,
        'contact_phone', r.contact_phone, 'names', array[a.visningsnavn, b.visningsnavn]
      ) order by r.created_at, r.id)
      from public.partner_registrations r
      join public.profiles a on a.id = r.payer_id
      join public.profiles b on b.id = r.partner_id
      where r.tournament_id = p_tournament
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_partner_league_draft(
  p_actor uuid, p_tournament uuid, p_version integer, p_pools jsonb, p_divisions jsonb
)
returns integer language plpgsql security definer set search_path = '' as $$
declare current_version integer;
begin
  if not exists (select 1 from public.profiles where id = p_actor and rolle = 'admin') then
    raise exception using errcode = '42501', message = 'Kun admin kan ændre puljer.';
  end if;

  -- Serialize against signup, cancellation, other editors and publication.
  perform 1 from public.partner_tournaments where id = p_tournament for update;
  if not found or public.partner_league_is_published(p_tournament) then
    raise exception using errcode = '22023', message = 'Puljekladden kan ikke redigeres for denne sæson.';
  end if;

  select version into current_version from public.partner_league_drafts where tournament_id = p_tournament;
  current_version := coalesce(current_version, 0);
  if p_version is distinct from current_version then
    raise exception using errcode = '40001', message = 'Kladden er ændret i en anden fane. Genindlæs siden, før du gemmer igen.';
  end if;

  if jsonb_typeof(p_pools) is distinct from 'array' or jsonb_typeof(p_divisions) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Ugyldig puljekladde.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_pools) pool
    where pool->>'division' is null or pool->>'division' not in ('open', 'mix', 'women')
      or jsonb_typeof(pool->'teams') is distinct from 'array'
  ) then
    raise exception using errcode = '22023', message = 'Ugyldig pulje eller række.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_pools) pool where jsonb_array_length(pool->'teams') > 6
  ) then
    raise exception using errcode = '22023', message = 'Der må højst være seks par i hver pulje.';
  end if;

  perform 1 from public.partner_registrations where tournament_id = p_tournament order by id for update;
  if exists (
    select 1 from jsonb_each_text(p_divisions) change
    left join public.partner_registrations r on r.id = change.key::uuid and r.tournament_id = p_tournament
    where r.id is null or r.status not in ('paid', 'pending')
      or change.value is null or change.value not in ('open', 'mix', 'women')
  ) then
    raise exception using errcode = '22023', message = 'En tilmelding eller række er ugyldig. Genindlæs siden.';
  end if;

  -- Recreate both players' reservations together so a correction also frees the old row.
  delete from public.partner_tournament_players
    where tournament_id = p_tournament
      and registration_id in (select key::uuid from jsonb_object_keys(p_divisions) as changes(key));
  update public.partner_registrations r set division = change.value
    from jsonb_each_text(p_divisions) change
    where r.id = change.key::uuid and r.tournament_id = p_tournament;
  insert into public.partner_tournament_players(tournament_id, player_id, registration_id, division)
    select r.tournament_id, player.id, r.id, r.division
    from public.partner_registrations r
    cross join lateral unnest(array[r.payer_id, r.partner_id]) player(id)
    where r.tournament_id = p_tournament
      and r.id in (select key::uuid from jsonb_object_keys(p_divisions) as changes(key));

  if exists (
    select team.id::uuid
    from jsonb_array_elements(p_pools) pool
    cross join lateral jsonb_array_elements_text(pool->'teams') team(id)
    group by team.id::uuid
    having count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_pools) pool
    cross join lateral jsonb_array_elements_text(pool->'teams') team(id)
    left join public.partner_registrations r on r.id = team.id::uuid and r.tournament_id = p_tournament
    where r.id is null or r.status not in ('paid', 'pending') or r.division <> pool->>'division'
  ) then
    raise exception using errcode = '22023', message = 'Hvert aktivt par kan kun placeres én gang og i sin egen række.';
  end if;

  insert into public.partner_league_drafts(tournament_id, version, pools)
    values (p_tournament, current_version + 1, p_pools)
    on conflict (tournament_id) do update set version = excluded.version, pools = excluded.pools;
  return current_version + 1;
exception when unique_violation then
  raise exception using errcode = '23505', message = 'En af spillerne er allerede tilmeldt i den valgte række.';
end;
$$;

drop function if exists public.publish_partner_league_pools(uuid, uuid, jsonb);

create or replace function public.publish_partner_league_pools(p_actor uuid, p_tournament uuid, p_elo jsonb, p_version integer)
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
  if not exists (select 1 from public.partner_registrations where tournament_id = p_tournament and status = 'paid') then
    raise exception using errcode = '22023', message = 'Der er ingen betalte tilmeldinger.';
  end if;
  if exists (
    select 1 from public.partner_registrations
    where tournament_id = p_tournament and status = 'paid' and not (id = any(team_ids))
  ) or exists (
    select 1 from public.partner_registrations
    where tournament_id = p_tournament and status = 'pending' and id = any(team_ids)
  ) then
    raise exception using errcode = '22023', message = 'Placér alle betalte par, og flyt par med udestående betaling ud af puljerne.';
  end if;

  if exists (
    select 1 from public.partner_registrations r
    join public.profiles a on a.id = r.payer_id
    join public.profiles b on b.id = r.partner_id
    where r.tournament_id = p_tournament and r.status = 'paid'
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
    join public.partner_registrations r on r.id = team.id::uuid and r.status = 'paid'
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

revoke all on function public.partner_league_is_published(uuid),
  public.save_partner_league_draft(uuid, uuid, integer, jsonb, jsonb),
  public.publish_partner_league_pools(uuid, uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.partner_league_is_published(uuid),
  public.save_partner_league_draft(uuid, uuid, integer, jsonb, jsonb),
  public.publish_partner_league_pools(uuid, uuid, jsonb, integer) to service_role;
notify pgrst, 'reload schema';
commit;
