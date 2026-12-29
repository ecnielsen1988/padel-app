'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Select from 'react-select';
import { MessageTimeline, ReplyComposer } from '../beskeder/InboxView';
import { startMatchRefresh } from '@/lib/matchRefresh';
import { supabase } from '@/lib/supabaseClient';
import { compareMatchTime, courtsForMatch, danishNow, encodeMatchSet, swapMatchPlayer, matchCourtLabel, matchCourts, matchTimeLabel, matchHourOptions, matchRequest, MatchRequestError, type MatchDetails, type MatchOpponentContact, type MatchSetDraft, type PlayerMatch } from '@/lib/playerMatches';

type Player = { id: string; name: string };
type Mode = 'overview' | 'edit' | 'result';
const panel = 'rounded-2xl border border-[#e9dfe9] bg-white p-4 sm:p-6 dark:border-white/10 dark:bg-[#201e31]';
const input = 'mt-1.5 w-full rounded-xl border border-[#dfd5e1] bg-white px-3 py-2.5 text-base dark:border-white/20 dark:bg-[#29263c]';
const primary = 'inline-flex items-center justify-center rounded-xl bg-[#bc135d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#a30e4e] disabled:opacity-50';
const secondary = 'inline-flex items-center justify-center rounded-xl border border-[#e9dfe9] px-4 py-2.5 text-sm font-bold hover:bg-pink-50 dark:border-white/20 dark:hover:bg-white/10';
const hours = matchHourOptions();
const emptySet = (): MatchSetDraft => ({ a: 0, b: 0, order: [1, 2, 3, 4] });

export default function MatchHub({ matchId }: { matchId?: string }) {
  const router = useRouter();
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [opponentContact, setOpponentContact] = useState<MatchOpponentContact | null>(null);
  const [meId, setMeId] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [slots, setSlots] = useState(['', '', '', '']);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [mode, setMode] = useState<Mode>('overview');
  const [creating, setCreating] = useState(false);
  const [details, setDetails] = useState<MatchDetails>(() => {
    const next = danishNow(new Date(Date.now() + 3600000));
    return { date: next.date, time: next.time.slice(0, 2) + ':00', location: '', court: '' };
  });
  const [revision, setRevision] = useState(1);
  const [sets, setSets] = useState<MatchSetDraft[]>([emptySet()]);
  const [reply, setReply] = useState('');
  const [showChat, setShowChat] = useState(false);
  const lastRead = useRef('');
  const currentRequest = useRef(0);
  const showLogin = useRef(false);
  const actionPanel = useRef<HTMLFormElement>(null);

  const refresh = useCallback(async () => {
    const request = ++currentRequest.current;
    try {
      const result = await matchRequest<{ matches: PlayerMatch[]; meId: string; opponentContact: MatchOpponentContact | null }>(matchId ? `?id=${matchId}` : '');
      if (request !== currentRequest.current) return;
      setMatches(result.matches);
      setOpponentContact(result.opponentContact);
      setMeId(result.meId);
      setLoadError('');
      showLogin.current = false;
    } catch (error) {
      if (request !== currentRequest.current) return;
      showLogin.current = error instanceof MatchRequestError && error.status === 401;
      setOpponentContact(null);
      if (showLogin.current) { setMatches([]); setMeId(''); }
      if (error instanceof MatchRequestError && error.status === 404) setMatches([]);
      throw error;
    }
  }, [matchId]);

  useEffect(() => {
    let alive = true;
    const stop = startMatchRefresh(async () => {
      try { await refresh(); }
      catch (error) { if (alive) setLoadError((error as Error).message); }
      finally { if (alive) setLoading(false); }
    });
    return () => {
      alive = false;
      currentRequest.current++;
      stop();
    };
  }, [refresh]);

  useEffect(() => {
    const updateHash = () => setShowChat(window.location.hash === '#samtale');
    updateHash();
    window.addEventListener('hashchange', updateHash);
    return () => window.removeEventListener('hashchange', updateHash);
  }, []);

  useEffect(() => {
    if (matchId || !meId) return;
    let alive = true;
    void (async () => {
      const { data, error } = await supabase.from('profiles').select('id,visningsnavn')
        .in('status', ['active', 'sleep']).not('visningsnavn', 'is', null).order('visningsnavn');
      if (!alive) return;
      if (error) { setError('Kunne ikke hente spillerlisten.'); return; }
      setPlayers(((data ?? []) as { id: string; visningsnavn: string }[]).map(p => ({ id: p.id, name: p.visningsnavn })));
      setSlots(prev => prev.some(Boolean) ? prev : [meId, '', '', '']);
    })();
    return () => { alive = false; };
  }, [meId, matchId]);

  const match = matchId ? matches[0] : undefined;
  const last = match?.last_message?.created_at;
  const visibleMatchId = match?.id;
  useEffect(() => {
    if (showChat && visibleMatchId && window.location.hash === '#samtale') {
      document.getElementById('samtale')?.scrollIntoView({ block: 'start' });
    }
  }, [visibleMatchId, showChat]);
  useEffect(() => {
    if (mode !== 'overview') actionPanel.current?.scrollIntoView({ block: 'start' });
  }, [mode]);
  useEffect(() => {
    if (!showChat || !matchId || !last || !match?.unread) return;
    const markRead = () => {
      if (document.visibilityState !== 'visible' || lastRead.current === last) return;
      lastRead.current = last;
      void matchRequest('', { action: 'read', id: matchId, through: last }).catch(() => { lastRead.current = ''; });
    };
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [matchId, last, match?.unread, showChat]);

  function change(field: keyof MatchDetails, value: string) {
    setDetails(prev => ({ ...prev, [field]: value, ...(field === 'location' && prev.location !== value ? { court: '' } : {}) }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true; setBusy(true); setError('');
    try {
      if (!matchId) {
        const result = await matchRequest<{ id: string }>('', { action: 'create', players: slots, ...details });
        router.push(`/kampe/${result.id}`);
        return;
      }
      if (mode === 'result') {
        await matchRequest('', { action: 'result', id: matchId, revision, sets: sets.filter(s => s.a || s.b).map(encodeMatchSet) });
        if (match?.league_pool_id) {
          router.replace(`/makkerrangliste/puljer/${match.league_pool_id}`);
        } else {
          router.replace('/mine');
        }
        return;
      }
      await matchRequest('', { action: 'update', id: matchId, revision, ...details });
      setMode('overview');
      await refresh().catch(() => setLoadError('Gemningen lykkedes, men den nye aftale kunne ikke hentes endnu.'));
    } catch (error) {
      setError((error as Error).message);
      void refresh().catch(() => {});
    } finally { saving.current = false; setBusy(false); }
  }

  async function changeBooking(item: PlayerMatch, action: 'confirm' | 'unschedule') {
    const prompt = action === 'confirm'
      ? 'Er banen booket, og har alle fire spillere sagt ja til aftalen?'
      : 'Annullér aftalen for alle fire spillere? Tid og bane fjernes, men kampen og beskederne bevares. Husk selv at afbestille banen.';
    if (saving.current || !window.confirm(prompt)) return;
    saving.current = true; setBusy(true); setError('');
    try {
      await matchRequest('', { action, id: item.id, revision: item.revision });
      setMode('overview');
      await refresh().catch(() => setLoadError('Ændringen er gemt. Genindlæs siden for at se den.'));
    } catch (error) {
      setError((error as Error).message);
      void refresh().catch(() => {});
    } finally { saving.current = false; setBusy(false); }
  }

  async function deleteMatch(item: PlayerMatch) {
    if (saving.current || !window.confirm('Slet kampen og dens beskedtråd for alle fire spillere? Det kan ikke fortrydes.')) return;
    saving.current = true; setBusy(true); setError('');
    try {
      await matchRequest('', { action: 'delete', id: item.id, revision: item.revision });
      currentRequest.current++;
      setMatches([]);
      router.replace('/kampe');
    } catch (error) {
      setError((error as Error).message);
      void refresh().catch(() => {});
    } finally { saving.current = false; setBusy(false); }
  }

  async function send(text: string) {
    if (!matchId) return false;
    setError('');
    try {
      await matchRequest('', { action: 'message', id: matchId, body: text });
      await refresh().catch(() => {});
      return true;
    } catch (error) { setError((error as Error).message); return false; }
  }

  const pendingMatches = matches.filter(item => item.result_kampid === null).sort(compareMatchTime);
  const now = danishNow();
  const matchStarted = match?.date && match.start_time ? `${match.date}T${match.start_time.slice(0,5)}` <= `${now.date}T${now.time}` : false;

  return <main className="min-h-screen bg-[#f5f3f8] p-4 pb-12 text-[#262337] dark:bg-[#161524] dark:text-[#f6f3fa] sm:p-8">
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex items-center justify-between gap-3">
        <Link href={matchId ? '/kampe' : '/startside'} className="text-sm font-bold text-[#a30e4e] dark:text-pink-300">← {matchId ? 'Mine kampe' : 'Forside'}</Link>
        <Link href="/beskeder" className="text-sm font-bold text-[#a30e4e] dark:text-pink-300">Beskeder</Link>
      </header>
      <h1 className="text-3xl font-black tracking-tight">{matchId ? match?.league_pool_id ? 'Makkerliga-kamp' : 'Kampaftale' : 'Mine kampe'}</h1>
      {match?.league_pool_id && <Link className={secondary} href={`/makkerrangliste/puljer/${match.league_pool_id}`}>Se puljen</Link>}
      {loadError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{loadError} {showLogin.current && <Link className="underline" href="/login">Log ind</Link>}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {loading ? <p>Henter kampe…</p> : !matchId ? <>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setError(''); setCreating(!creating); }} className={primary} disabled={!meId}>{creating ? 'Luk oprettelse' : '+ Opret kamp'}</button>
          <Link className={secondary} href="/mine">Egne resultater</Link>
          <Link className={secondary} href="/newscore">Indberet en spillet kamp uden aftale</Link>
        </div>
        {creating && <form onSubmit={save} className={panel + ' space-y-4'}>
          <h2 className="text-xl font-extrabold">Opret kamp</h2>
          <p className="text-sm opacity-75">Vælg fire spillere. De får en fælles tråd med kampaftalen.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {slots.map((id, index) => {
              const options = players.filter(p => !slots.includes(p.id) || p.id === id).map(p => ({ value: p.id, label: p.name }));
              const selected = options.find(option => option.value === id) ?? null;
              return <div key={index}>
                <label className="text-sm font-bold" htmlFor={`match-player-${index}`}>Hold {index < 2 ? 'A' : 'B'} · Spiller {index % 2 + 1}</label>
                <Select className="mt-1.5 text-[#262337]" inputId={`match-player-${index}`} instanceId={`match-player-${index}`} placeholder="Søg efter spiller"
                  noOptionsMessage={() => 'Ingen spillere fundet'} options={options} value={selected} isDisabled={busy}
                  onChange={option => setSlots(prev => prev.map((p, i) => i === index ? option?.value ?? '' : p))} />
              </div>;
            })}
          </div>
          <DetailsFields value={details} change={change} disabled={busy} />
          <button type="submit" className={primary} disabled={busy || slots.some(slot => !slot) || !slots.includes(meId)}>{busy ? 'Opretter…' : 'Opret kamp og tråd'}</button>
        </form>}
        {pendingMatches.length === 0 && !loadError && <p className={panel}>Du har ingen kampe, der afventer et resultat.</p>}
        {pendingMatches.map(item => <Link href={`/kampe/${item.id}`} className={panel + ' block hover:border-pink-400'} key={item.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-extrabold">{matchTimeLabel(item)}</h2>
            <div className="flex items-center gap-2">
              <MatchStatus match={item} />
              {item.unread > 0 && <span className="text-xs font-bold text-pink-700 dark:text-pink-300">{item.unread} ulæste</span>}
            </div>
          </div>
          {item.location && item.court && <p className="mt-1 text-sm">{item.location} · {matchCourtLabel(item.court)}</p>}
          <p className="mt-2 text-sm opacity-75">{item.players.map(p => p.name).join(', ')}</p>
        </Link>)}
      </> : match && <>
        <section className={panel + ' space-y-4'}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-xl font-extrabold">{matchTimeLabel(match)}</h2>
              {match.location && match.court && <p>{match.location} · {matchCourtLabel(match.court)}</p>}
            </div>
            <MatchStatus match={match} />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {[0, 2].map((start, index) => <div key={start} className="rounded-xl bg-[#f7f3f8] p-3 dark:bg-[#29263c]">
              <p className="text-xs font-bold uppercase tracking-wide opacity-70">Hold {index ? 'B' : 'A'}</p>
              <p className="mt-1 text-sm font-bold">{match.players.slice(start, start + 2).map(p => p.name).join(' & ')}</p>
            </div>)}
          </div>
          {opponentContact && <div>
            <p className="text-sm font-bold">Modstanderparrets kontaktperson</p>
            <p className="text-sm">{opponentContact.name} · <a className="font-semibold underline" href={`tel:${opponentContact.phone}`}>{opponentContact.phone}</a></p>
          </div>}
          {match.league_pool_id && !match.confirmed_at && <p className="text-sm opacity-75">
            Aftal tid med de andre spillere, og book banen. Registrér og bekræft derefter aftalen her. <Link href="/makkerrangliste/reglement#booking" className="font-semibold underline">Sådan gør I</Link>
          </p>}
          <div className="flex flex-wrap gap-2">
            <a className={primary} href="#samtale" onClick={() => setShowChat(true)}>💬 Beskeder til alle fire{match.unread && !showChat ? ` (${match.unread})` : ''}</a>
            {!match.result_kampid && <button type="button" className={secondary} onClick={() => {
              setError(''); setRevision(match.revision);
              const court = match.court?.replace(/^Bane\s+/i, '') ?? '';
              const time = match.start_time?.slice(0, 5) ?? '';
              const location = match.location ?? '';
              setDetails({
                date: match.date ?? '', time: hours.includes(time) ? time : '',
                location: courtsForMatch(location).length ? location : '',
                court: courtsForMatch(location).includes(court) ? court : '',
              });
              setMode('edit');
            }}>{match.date ? 'Ændr aftale' : match.league_pool_id ? 'Registrér kampaftale' : 'Foreslå tidspunkt'}</button>}
            {!match.result_kampid && match.date && !match.confirmed_at && <button type="button" className={secondary} disabled={busy} onClick={() => void changeBooking(match, 'confirm')}>Bekræft booking</button>}
            {match.league_pool_id && match.date && !match.result_kampid && <button type="button" className={secondary + ' text-red-700 dark:text-red-300'} disabled={busy} onClick={() => void changeBooking(match, 'unschedule')}>Annullér aftale</button>}
            {!match.result_kampid && matchStarted && (!match.league_pool_id || match.confirmed_at) && <button type="button" className={secondary} onClick={() => {
              setError(''); setRevision(match.revision);
              if (match.league_pool_id) setSets([emptySet(), emptySet()]);
              setMode('result');
            }}>Indtast resultat</button>}
            {!match.result_kampid && !match.league_pool_id && <button type="button" className={secondary + ' text-red-700 dark:text-red-300'} disabled={busy} onClick={() => void deleteMatch(match)}>Slet kamp</button>}
          </div>
          {match.result_kampid ? <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">Resultat indberettet · {match.result_sets?.map(s => `${s.a}–${s.b}`).join(', ')}</p>
            : match.date && !matchStarted && <p className="text-sm opacity-75">Du kan indberette resultatet efter det aftalte starttidspunkt.</p>}
        </section>
        {mode !== 'overview' && !match.result_kampid && <form ref={actionPanel} className={panel + ' space-y-4'} onSubmit={save}>
          <h2 className="text-lg font-extrabold">{mode === 'edit' ? 'Ændr kampaftalen' : 'Indtast sæt'}</h2>
          {mode === 'edit' ? <>
            {match.confirmed_at && <p className="text-sm opacity-75">Hvis du ændrer aftalen, skal bookingen bekræftes igen.</p>}
            <DetailsFields value={details} change={change} disabled={busy} />
          </> : <>
            <p className="text-sm opacity-75">{match.league_pool_id
              ? 'Indtast to eller tre fulde sæt. Kampen tæller dobbelt på ranglisten.'
              : 'Vælg et andet navn på en plads for at bytte de to spillere.'}</p>
            {sets.map((set, index) => {
              const update = (edit: (current: MatchSetDraft) => MatchSetDraft) =>
                setSets(prev => prev.map((current, i) => i === index ? edit(current) : current));
              return <fieldset key={index} className="space-y-3 rounded-xl border border-[#e9dfe9] p-3 dark:border-white/10">
                <legend className="px-2 text-sm font-bold">Sæt {index + 1}</legend>
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                  {(['a', 'b'] as const).map((side, team) => {
                    const label = `Hold ${side.toUpperCase()}`;
                    return <div key={side} className={`min-w-0 space-y-2 ${team === 0 ? 'col-start-1' : 'col-start-3'} row-start-1`}>
                      <h3 className="text-sm font-bold">{label}</h3>
                      {[0, 1].map(i => {
                        const slot = team * 2 + i;
                        if (match.league_pool_id) return <p key={slot} className="truncate text-sm">{match.players[slot]?.name}</p>;
                        return <select key={slot} aria-label={`Sæt ${index + 1}, ${label}, spiller ${i + 1}`} className={input + ' m-0 min-w-0 truncate px-2'} value={set.order[slot]} disabled={busy}
                          onChange={e => {
                            const player = Number(e.target.value);
                            update(current => ({ ...current, order: swapMatchPlayer(current.order, slot, player) }));
                          }}>
                          {match.players.map((p, player) => <option key={p.id} value={player + 1}>{p.name}</option>)}
                        </select>;
                      })}
                      <select aria-label={`Sæt ${index + 1}, ${label}, score`} className={input + ' m-0 text-center font-bold'} value={set[side]} disabled={busy}
                        onChange={e => {
                          const score = Number(e.target.value);
                          update(current => ({ ...current, [side]: score }));
                        }}>
                        {Array.from({length: 8}, (_, value) => <option key={value}>{value}</option>)}
                      </select>
                    </div>;
                  })}
                  <span className="col-start-2 row-start-1 text-xs font-bold opacity-75">mod</span>
                </div>
                {sets.length > (match.league_pool_id ? 2 : 1) && <button className="text-sm font-bold text-[#a30e4e] dark:text-pink-300" type="button" disabled={busy} onClick={() => setSets(prev => prev.filter((_, i) => i !== index))}>Fjern sæt</button>}
              </fieldset>;
            })}
            {sets.length < (match.league_pool_id ? 3 : 12) && <button type="button" className={secondary} disabled={busy} onClick={() => setSets(prev => [...prev, emptySet()])}>+ Tilføj sæt</button>}
          </>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={primary} disabled={busy || (mode === 'result' && !sets.some(s => s.a || s.b))}>{busy ? 'Gemmer…' : mode === 'result' ? 'Indberet resultat' : 'Gem aftale'}</button>
            <button type="button" disabled={busy} className={secondary} onClick={() => setMode('overview')}>Annuller</button>
          </div>
        </form>}
        {showChat && <section id="samtale" className="flex h-[min(650px,76dvh)] min-h-80 scroll-mt-4 flex-col overflow-hidden rounded-2xl border border-[#e9dfe9] bg-white dark:border-white/10 dark:bg-[#201e31]">
          <h2 className="shrink-0 border-b border-[#e9dfe9] px-4 py-3 font-extrabold dark:border-white/10">Kamptråd · 4 spillere</h2>
          <MessageTimeline messages={match.messages ?? []} meId={meId} visible senderName={id => match.players.find(player => player.id === id)?.name ?? 'Spiller'} />
          <ReplyComposer text={reply} onChange={setReply} onSend={send} />
        </section>}
      </>}
    </div>
  </main>;
}

function MatchStatus({ match }: { match: PlayerMatch }) {
  const confirmed = !!match.confirmed_at;
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${confirmed || match.result_kampid ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'}`}>
    {match.result_kampid ? 'Indberettet' : confirmed ? 'Bekræftet' : 'Åben'}
  </span>;
}

function DetailsFields({ value, change, disabled }: { value: MatchDetails; change: (field: keyof MatchDetails, value: string) => void; disabled: boolean }) {
  const courts = courtsForMatch(value.location);
  return <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm font-bold">Dato<input className={input} type="date" required disabled={disabled} value={value.date} onChange={e => change('date', e.target.value)} /></label>
    <label className="text-sm font-bold">Tidspunkt
      <select className={input} required disabled={disabled} value={value.time} onChange={e => change('time', e.target.value)}>
        <option value="">Vælg tidspunkt</option>
        {hours.map(hour => <option key={hour} value={hour}>{hour}</option>)}
      </select>
    </label>
    <label className="text-sm font-bold">Sted
      <select className={input} required disabled={disabled} value={value.location} onChange={e => change('location', e.target.value)}>
        <option value="">Vælg sted</option>
        {Object.keys(matchCourts).map(location => <option key={location}>{location}</option>)}
      </select>
    </label>
    <label className="text-sm font-bold">Bane
      <select className={input} required disabled={disabled || !courts.length} value={value.court} onChange={e => change('court', e.target.value)}>
        <option value="">{courts.length ? 'Vælg bane' : 'Vælg sted først'}</option>
        {courts.map(court => <option key={court} value={court}>{matchCourtLabel(court)}</option>)}
      </select>
    </label>
  </div>;
}
