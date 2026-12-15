-- Run after the Makkerliga payment and draft migrations. Safe to run again.
begin;

create or replace function public.partner_league_pools_for(p_actor uuid, p_tournament uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pool.id, 'division', pool.division, 'number', pool.number, 'own_team_id', own.id,
    'teams', (
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'names', array[a.visningsnavn, b.visningsnavn],
        'contact_phone', case when own.id is not null then r.contact_phone end
      ) order by team.seed_points desc, r.id)
      from public.partner_league_pool_teams team
      join public.partner_registrations r on r.id = team.registration_id
      join public.profiles a on a.id = r.payer_id
      join public.profiles b on b.id = r.partner_id
      where team.pool_id = pool.id
    ),
    'matches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', case when access.is_player then m.id end,
        'team_a', m.league_team_a, 'team_b', m.league_team_b,
        'date', schedule.date, 'start_time', schedule.start_time,
        'location', schedule.location, 'court', schedule.court,
        'confirmed', m.confirmed_at is not null,
        'sets', case when m.result_kampid is not null then (
          select jsonb_agg(jsonb_build_object('a', item->'a', 'b', item->'b') order by position)
          from jsonb_array_elements(m.result_sets) with ordinality as score(item, position)
        ) end
      ) order by schedule.date nulls last, schedule.start_time, m.league_team_a, m.league_team_b)
      from public.player_matches m
      cross join lateral (select p_actor = any(m.players) as is_player) access
      left join lateral (
        select m.date, m.start_time, m.location, m.court
        where access.is_player or m.confirmed_at is not null
      ) schedule on true
      where m.league_pool_id = pool.id
    ), '[]'::jsonb)
  ) order by pool.division, pool.number), '[]'::jsonb)
  from public.partner_league_pools pool
  left join lateral (
    select r.id
    from public.partner_league_pool_teams team
    join public.partner_registrations r on r.id = team.registration_id
    where team.pool_id = pool.id and p_actor in (r.payer_id, r.partner_id)
  ) own on true
  where pool.tournament_id = p_tournament;
$$;

create or replace function public.confirmed_partner_league_matches(p_tournament uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', m.date, 'start_time', m.start_time, 'location', m.location, 'court', m.court,
    'division', pool.division, 'pool', pool.number, 'pool_id', pool.id,
    'home_names', array[home_contact.visningsnavn, home_partner.visningsnavn],
    'away_names', array[away_contact.visningsnavn, away_partner.visningsnavn]
  ) order by m.date, m.start_time, m.location, m.court, m.id), '[]'::jsonb)
  from public.player_matches m
  join public.partner_league_pools pool on pool.id = m.league_pool_id
  join public.partner_registrations home on home.id = m.league_team_a
  join public.partner_registrations away on away.id = m.league_team_b
  join public.profiles home_contact on home_contact.id = home.payer_id
  join public.profiles home_partner on home_partner.id = home.partner_id
  join public.profiles away_contact on away_contact.id = away.payer_id
  join public.profiles away_partner on away_partner.id = away.partner_id
  where pool.tournament_id = p_tournament
    and m.confirmed_at is not null
    and m.result_kampid is null
    and m.date >= (now() at time zone 'Europe/Copenhagen')::date;
$$;

create or replace function public.partner_league_opponent_contact(p_actor uuid, p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', profile.visningsnavn, 'phone', opponent.contact_phone)
  from public.player_matches m
  join public.partner_registrations a on a.id = m.league_team_a
  join public.partner_registrations b on b.id = m.league_team_b
  join public.partner_registrations opponent on opponent.id = case
    when p_actor in (a.payer_id, a.partner_id) then b.id
    when p_actor in (b.payer_id, b.partner_id) then a.id
  end
  join public.profiles profile on profile.id = opponent.payer_id
  where m.id = p_match and p_actor = any(m.players) and opponent.contact_phone is not null;
$$;

revoke all on function public.partner_league_pools_for(uuid, uuid),
  public.confirmed_partner_league_matches(uuid), public.partner_league_opponent_contact(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.partner_league_pools_for(uuid, uuid),
  public.confirmed_partner_league_matches(uuid), public.partner_league_opponent_contact(uuid, uuid)
  to service_role;
notify pgrst, 'reload schema';
commit;
