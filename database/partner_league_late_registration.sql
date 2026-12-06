-- Run after partner_league_manual_payment.sql and partner_league_draft.sql.
begin;

create or replace function public.reserve_partner_registration(
  p_tournament uuid, p_payer uuid, p_partner uuid, p_division text, p_merchant text, p_allow_late boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry_id uuid;
  payer_gender text;
  partner_gender text;
begin
  perform 1 from public.partner_tournaments
  where id = p_tournament
    and (p_allow_late or closes_on >= timezone('Europe/Copenhagen', now())::date)
  for share;
  if not found then
    raise exception using errcode = '22023', message = 'Tilmeldingen til turneringen er lukket.';
  end if;

  if p_payer is null or p_partner is null or p_payer = p_partner
    or p_division is null or p_division not in ('open', 'mix', 'women') then
    raise exception using errcode = '22023', message = 'Vælg en række og en anden spiller som makker.';
  end if;

  select lower(trim(koen)) into payer_gender from public.profiles
  where id = p_payer and trim(visningsnavn) <> '';
  if not found then
    raise exception using errcode = '22023', message = 'Udfyld dit spillernavn på din profil.';
  end if;

  select lower(trim(koen)) into partner_gender from public.profiles
  where id = p_partner and trim(visningsnavn) <> '';
  if not found then
    raise exception using errcode = '22023', message = 'Vælg en makker med en spillerprofil.';
  end if;

  if p_division = 'women' and (payer_gender is distinct from 'kvinde' or partner_gender is distinct from 'kvinde') then
    raise exception using errcode = '22023', message = 'Kvinderækken kræver to kvinder.';
  end if;

  if p_division = 'mix' and not coalesce(
    (payer_gender = 'kvinde' and partner_gender = 'mand') or
    (payer_gender = 'mand' and partner_gender = 'kvinde'), false
  ) then
    raise exception using errcode = '22023', message = 'Mix kræver én kvinde og én mand.';
  end if;

  insert into public.partner_registrations(tournament_id, payer_id, partner_id, division, merchant)
    values (p_tournament, p_payer, p_partner, p_division, p_merchant)
    returning id into entry_id;

  insert into public.partner_tournament_players(tournament_id, player_id, registration_id, division)
    select p_tournament, player_id, entry_id, p_division
    from unnest(array[p_payer, p_partner]) as player(player_id)
    order by player_id;

  return entry_id;
exception when unique_violation then
  raise exception using errcode = '23505', message = 'En af jer har allerede en tilmelding i denne række.';
end;
$$;

-- Keep the existing signature and deadline for public signup.
create or replace function public.reserve_partner_registration(
  p_tournament uuid, p_payer uuid, p_partner uuid, p_division text, p_merchant text
)
returns uuid language sql security definer set search_path = '' as $$
  select public.reserve_partner_registration(p_tournament, p_payer, p_partner, p_division, p_merchant, false);
$$;

create or replace function public.add_partner_league_registration(
  p_actor uuid, p_tournament uuid, p_payer uuid, p_partner uuid, p_division text, p_phone text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry_id uuid;
  registration jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_actor and rolle = 'admin') then
    raise exception using errcode = '42501', message = 'Kun admin kan tilføje par.';
  end if;
  if p_phone is null or p_phone !~ '^\+?[0-9]{8,15}$' then
    raise exception using errcode = '22023', message = 'Indtast et gyldigt telefonnummer med 8–15 cifre.';
  end if;

  -- Serialize with publication so no pair can be added after the pools go live.
  perform 1 from public.partner_tournaments where id = p_tournament for update;
  if not found then
    raise exception using errcode = '22023', message = 'Turneringen blev ikke fundet.';
  end if;
  if public.partner_league_is_published(p_tournament) then
    raise exception using errcode = '22023', message = 'Puljerne er allerede offentliggjort.';
  end if;

  entry_id := public.reserve_partner_registration(p_tournament, p_payer, p_partner, p_division, 'manual:102438', true);
  update public.partner_registrations r set contact_phone = p_phone
  from public.profiles a, public.profiles b
  where r.id = entry_id and a.id = r.payer_id and b.id = r.partner_id
  returning jsonb_build_object(
    'id', r.id, 'division', r.division, 'status', r.status, 'created_at', r.created_at,
    'contact_phone', r.contact_phone, 'names', array[a.visningsnavn, b.visningsnavn]
  ) into registration;
  return registration;
end;
$$;

revoke all on function public.reserve_partner_registration(uuid, uuid, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.add_partner_league_registration(uuid, uuid, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.add_partner_league_registration(uuid, uuid, uuid, uuid, text, text)
  to service_role;
notify pgrst, 'reload schema';
commit;
