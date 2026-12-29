-- Run after partner_league.sql. Safe to rerun.
begin;
create or replace function public.unschedule_partner_match(p_actor uuid, p_id uuid, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.player_matches%rowtype;
  note text;
begin
  select * into m from public.player_matches
    where id = p_id and league_pool_id is not null and players @> array[p_actor] for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Kampen blev ikke fundet.';
  end if;
  if m.result_kampid is not null then
    raise exception using errcode = '40001', message = 'Resultatet er allerede indberettet.';
  end if;
  if m.date is null or m.revision is distinct from p_revision then
    raise exception using errcode = '40001', message = 'Aftalen er ændret. Hent kampen igen.';
  end if;
  note := 'Aftalen den ' || to_char(m.date, 'DD.MM.YYYY') || ' kl. ' || to_char(m.start_time, 'HH24:MI')
    || ' er annulleret. Aftal en ny tid her i tråden.';
  update public.player_matches set date = null, start_time = null, location = null,
    court = null, confirmed_at = null, revision = revision + 1 where id = m.id;
  insert into public.player_match_messages(match_id, sender_id, body) values(m.id, p_actor, note);
  return jsonb_build_object('id', m.id, 'players', m.players, 'note', note);
end;
$$;
revoke all on function public.unschedule_partner_match(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.unschedule_partner_match(uuid, uuid, integer) to service_role;
commit;
