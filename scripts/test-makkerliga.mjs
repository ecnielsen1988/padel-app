import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
// Disposable PostgreSQL test; never connects to Supabase.
const {PGlite} = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const read=f=>readFileSync(`${process.cwd()}/database/${f}.sql`,'utf8');
await db.exec(`create role anon; create role authenticated; create role service_role;
create table profiles(id uuid primary key, visningsnavn text, status text, koen text, rolle text);
create table newresults(id bigint generated always as identity primary key,date date,"holdA1" text,"holdA2" text,"holdB1" text,"holdB2" text,"scoreA" int,"scoreB" int,finish bool,event bool,tiebreak text,kampid int,indberettet_af text);`);
for(const f of ['player_matches','player_match_booking','player_match_delete','partner_tournaments','partner_tournaments_per_division','partner_tournaments_winter_2027','partner_league','partner_league_manual_payment','partner_league_cancel_registration','partner_league_draft','partner_league_late_registration','partner_league_player_views','partner_league_publish_pending']) await db.exec(read(f));
await db.exec(read('partner_league_manual_payment'));
await db.exec(read('partner_league_cancel_registration'));
await db.exec(read('partner_league_draft'));
await db.exec(read('partner_league_late_registration'));
await db.exec(read('partner_league_player_views'));
await db.exec(read('partner_league_publish_pending'));
await db.exec(read('partner_league_unschedule'));
const ids=Array.from({length:8},(_,i)=>`00000000-0000-4000-8000-00000000000${i+1}`);
for(let i=0;i<ids.length;i++) await db.query('insert into profiles values($1,$2,$3,$4,$5)',[ids[i],`Spiller ${i+1}`,'active',i%2?'kvinde':'mand',i===5?'admin':'spiller']);
const tournament='8296c11a-14e7-4c8e-b27d-f0a3bd4023e3';
await db.query('update partner_tournaments set closes_on=current_date+10, play_date=current_date+365 where id=$1',[tournament]);
const register=async (a,b,division='open',phone='12345678')=>(await db.query('select register_manual_partner_team($1,$2,$3,$4,$5) as id',[tournament,a,b,division,phone])).rows[0].id;
await assert.rejects(register(ids[0],ids[1],'open','123'),{code:'22023'});
let first=await register(ids[0],ids[1]);
assert.equal((await db.query('select status from partner_registrations where id=$1',[first])).rows[0].status,'pending');
await assert.rejects(register(ids[0],ids[2]),{code:'23505'});
await register(ids[0],ids[1],'mix');
let second=await register(ids[2],ids[3]);
const confirm=(actor,id)=>db.query('select confirm_manual_partner_payment($1,$2,$3)',[actor,id,tournament]);
await assert.rejects(confirm(ids[0],first),{code:'42501'});
await confirm(ids[5],first); await confirm(ids[5],first);
const cancel=(actor,id)=>db.query('select cancel_partner_league_registration($1,$2,$3)',[actor,id,tournament]);
await assert.rejects(cancel(ids[0],first),{code:'42501'});
await cancel(ids[5],first); await cancel(ids[5],first);
assert.equal((await db.query('select status from partner_registrations where id=$1',[first])).rows[0].status,'cancelled');
assert.equal((await db.query('select count(*)::int as n from partner_tournament_players where player_id=$1 and division=$2',[ids[0],'mix'])).rows[0].n,1);
first=await register(ids[0],ids[1]); await confirm(ids[5],first);
await cancel(ids[5],second);
second=await register(ids[2],ids[3]); await confirm(ids[5],second);
const corrected = await register(ids[5], ids[7]);
const womenPaid = await register(ids[1], ids[3], 'women');
await confirm(ids[5],womenPaid);
const roster = async () => (await db.query('select partner_league_roster($1,$2) as data',[ids[5],tournament])).rows[0].data;
const published = async () => (await db.query('select partner_league_is_published($1) as value',[tournament])).rows[0].value;
const pools = async actor => (await db.query('select partner_league_pools_for($1,$2) as pools',[actor,tournament])).rows[0].pools;
const calendar = async () => (await db.query('select confirmed_partner_league_matches($1) as matches',[tournament])).rows[0].matches;
const save = (version, pools, divisions = {}, actor = ids[5]) =>
  db.query('select save_partner_league_draft($1,$2,$3,$4,$5) as version',[actor,tournament,version,JSON.stringify(pools),JSON.stringify(divisions)]);
const elo = JSON.stringify(Object.fromEntries(ids.map((_,i)=>[`Spiller ${i+1}`,1000-i])));
const publish = (version) => db.query('select publish_partner_league_pools($1,$2,$3,$4)',[ids[5],tournament,elo,version]);
const publishWithPending = (version, actor = ids[5], points = elo) =>
  db.query('select publish_partner_league_pools($1,$2,$3,$4,true)',[actor,tournament,points,version]);
const draft = [{division:'open',teams:[first,second]},{division:'women',teams:[corrected,womenPaid]}];
await assert.rejects(save(0, draft, {[corrected]:'women'}, ids[0]), {code:'42501'});
await assert.rejects(save(0, [], {[first]:'mix'}), {code:'23505'});
await assert.rejects(save(0, [{division:'open',teams:[first,first]}]), {code:'22023'});
await assert.rejects(save(0, [{division:'open',teams:Array(7).fill(first)}]), {code:'22023'});
await assert.rejects(save(0, [{division:'open',teams:[corrected]}], {[corrected]:'women'}), {code:'22023'});
assert.equal((await roster()).registrations.find(({id}) => id === corrected).division, 'open');
assert.equal((await save(0, draft, {[corrected]:'women'})).rows[0].version, 1);
assert.deepEqual((await roster()).draft, {version:1,pools:draft});
assert.equal((await roster()).registrations.find(({id}) => id === corrected).division, 'women');
assert.deepEqual((await db.query('select division from partner_tournament_players where registration_id=$1',[corrected])).rows,[{division:'women'},{division:'women'}]);
await assert.rejects(save(0, draft), {code:'40001'});
assert.equal(await published(), false);
assert.deepEqual(await pools(ids[0]), []);
assert.deepEqual(await pools(null), []);
assert.deepEqual(await calendar(), []);
await assert.rejects(publish(1), {code:'22023'});
await db.query('update partner_tournaments set closes_on=current_date-1 where id=$1',[tournament]);
const addLate = async (actor, payer, partner, division = 'open', phone = '+4512345678') =>
  (await db.query('select add_partner_league_registration($1,$2,$3,$4,$5,$6) as registration',
    [actor,tournament,payer,partner,division,phone])).rows[0].registration;
await assert.rejects(register(ids[4],ids[6]), {code:'22023'});
await assert.rejects(addLate(ids[0],ids[4],ids[6]), {code:'42501'});
await assert.rejects(addLate(ids[5],ids[4],ids[4]), {code:'22023'});
await assert.rejects(addLate(ids[5],ids[4],ids[6],'mix'), {code:'22023'});
await assert.rejects(addLate(ids[5],ids[4],ids[6],'open','123'), {code:'22023'});
await assert.rejects(addLate(ids[5],ids[0],ids[6]), {code:'23505'});
const late = await addLate(ids[5],ids[4],ids[6]);
assert.equal(late.status, 'pending');
assert.equal(late.contact_phone, '+4512345678');
assert.deepEqual(late.names, ['Spiller 5','Spiller 7']);
assert.deepEqual((await roster()).draft, {version:1,pools:draft});
await confirm(ids[5],late.id);
assert.equal((await roster()).registrations.find(({id}) => id === late.id).status, 'paid');
await assert.rejects(publishWithPending(1), {code:'22023', message:'Placér alle betalte par i puljerne.'});
await cancel(ids[5],late.id);
await assert.rejects(publish(0), {code:'40001'});
await assert.rejects(publish(1), {code:'22023'});
await assert.rejects(publishWithPending(0), {code:'40001'});
await assert.rejects(publishWithPending(1, ids[0]), {code:'42501'});
const incompleteElo = JSON.parse(elo);
delete incompleteElo['Spiller 8'];
await assert.rejects(publishWithPending(1, ids[5], JSON.stringify(incompleteElo)), {
  code:'22023', message:'Der mangler ranglistepoint for mindst én tilmeldt spiller.',
});
await publishWithPending(1);
await publish(1);
assert.equal(await published(), true);
assert.equal((await roster()).registrations.find(({id}) => id === corrected).status, 'pending');
await assert.rejects(addLate(ids[5],ids[4],ids[6]), {code:'22023',message:'Puljerne er allerede offentliggjort.'});
await assert.rejects(save(1, draft), {code:'22023'});
await assert.rejects(cancel(ids[5],first),{code:'22023'});
const publishedPools = await pools(ids[0]);
assert.equal(publishedPools.length, 2);
assert.equal(publishedPools[0].matches.length, 1);
assert.deepEqual(publishedPools[0].teams.map(({id}) => id), [first,second]);
assert.deepEqual(publishedPools[1].teams.map(({id}) => id), [womenPaid,corrected]);
assert.equal(publishedPools[1].matches.length, 1);
assert.equal(publishedPools[0].own_team_id, first);
assert.equal(publishedPools[0].teams[1].contact_phone, '12345678');
assert.equal(publishedPools[1].own_team_id, null);
assert.equal(publishedPools[1].teams[0].contact_phone, null);
assert.equal((await pools(ids[7]))[1].own_team_id, corrected);
assert.ok((await pools(ids[7]))[1].matches[0].id);
await confirm(ids[5], corrected);
assert.equal((await roster()).registrations.find(({id}) => id === corrected).status, 'paid');
for (const viewer of [null, ids[4], ids[5]]) {
  const [outsidePool] = await pools(viewer);
  assert.equal(outsidePool.own_team_id, null);
  assert.ok(outsidePool.teams.every(({contact_phone}) => contact_phone === null));
  assert.equal(outsidePool.matches[0].id, null);
}

const fixture = publishedPools[0].matches[0];
const opponentContact = async actor => (await db.query(
  'select partner_league_opponent_contact($1,$2) as contact', [actor,fixture.id],
)).rows[0].contact;
assert.deepEqual(await opponentContact(ids[1]), {name:'Spiller 3',phone:'12345678'});
assert.deepEqual(await opponentContact(ids[3]), {name:'Spiller 1',phone:'12345678'});
assert.equal(await opponentContact(ids[4]), null);
assert.equal(await opponentContact(null), null);
const matchAction = (actor, action, input) => db.query(
  'select player_match_action($1,$2,$3,$4)', [actor, action, fixture.id, JSON.stringify(input)],
);
const today = (await db.query("select (now() at time zone 'Europe/Copenhagen')::date::text as day")).rows[0].day;
const booking = {date:today,time:'18:00',location:'Helsinge',court:'2'};
await matchAction(ids[0], 'update', {...booking, revision:1});
assert.equal((await pools(ids[1]))[0].matches[0].date, booking.date);
assert.equal((await pools(ids[1]))[0].matches[0].confirmed, false);
for (const field of ['date', 'start_time', 'location', 'court']) {
  assert.equal((await pools(null))[0].matches[0][field], null);
}
assert.deepEqual(await calendar(), []);
await assert.rejects(matchAction(ids[4], 'confirm', {revision:2}), {code:'P0002'});
await matchAction(ids[2], 'confirm', {revision:2});
assert.equal((await pools(null))[0].matches[0].date, booking.date);
const fixtureNames = new Map(publishedPools[0].teams.map(team => [team.id,team.names]));
assert.deepEqual(await calendar(), [{
  date: booking.date, start_time:'18:00:00', location:booking.location, court:booking.court,
  division:'open', pool:1, pool_id:publishedPools[0].id,
  home_names:fixtureNames.get(fixture.team_a), away_names:fixtureNames.get(fixture.team_b),
}]);
const unschedule = (actor, revision) => db.query('select unschedule_partner_match($1,$2,$3)', [actor,fixture.id,revision]);
await assert.rejects(unschedule(ids[4],2), {code:'P0002'});
await assert.rejects(unschedule(ids[1],1), {code:'40001'});
const messages = async () => (await db.query('select body from player_match_messages where match_id=$1 order by created_at',[fixture.id])).rows;
const before = await messages();
await unschedule(ids[1],2);
const after = await messages();
assert.deepEqual(after.slice(0,-1),before);
assert.match(after.at(-1).body,/annulleret/);
assert.deepEqual(await calendar(),[]);
await assert.rejects(unschedule(ids[1],3), {code:'40001'});
await assert.rejects(matchAction(ids[2],'confirm',{revision:3}), {code:'22023'});
await matchAction(ids[1], 'update', {...booking, time:'00:00', revision:3});
assert.deepEqual(await calendar(), []);
assert.equal((await pools(ids[5]))[0].matches[0].start_time, null);
await matchAction(ids[2], 'confirm', {revision:4});
assert.equal((await calendar())[0].start_time, '00:00:00');
await db.query('update player_matches set date = date - 1 where id = $1', [fixture.id]);
assert.deepEqual(await calendar(), []);
await db.query('update player_matches set date = $1 where id = $2', [today, fixture.id]);
await matchAction(ids[2], 'result', {revision:4, sets:[{a:6,b:0,partner:2},{a:6,b:1,partner:2}]});
assert.deepEqual(await calendar(), []);
assert.deepEqual((await pools(null))[0].matches[0].sets, [{a:6,b:0},{a:6,b:1}]);

await assert.rejects(unschedule(ids[1],4), {code:'40001'});
await db.exec('set role authenticated');
await assert.rejects(unschedule(ids[1],4), {code:'42501'});
await assert.rejects(publishWithPending(1), {code:'42501'});
await assert.rejects(pools(ids[0]), {code:'42501'});
await assert.rejects(calendar(), {code:'42501'});
await assert.rejects(opponentContact(ids[0]), {code:'42501'});
await assert.rejects(addLate(ids[5],ids[4],ids[6]), {code:'42501'});
await assert.rejects(db.query('select reserve_partner_registration($1,$2,$3,$4,$5,true)',
  [tournament,ids[4],ids[6],'open','manual:102438']), {code:'42501'});
await assert.rejects(register(ids[4],ids[5]),{code:'42501'});
await assert.rejects(cancel(ids[5],first),{code:'42501'});
await assert.rejects(save(1, draft),{code:'42501'});
console.log('PASS: registration, drafts, publication, pool privacy, booking and calendar, RPC permissions');
await db.close();

const module = {exports:{}};
vm.runInNewContext(ts.transpile(readFileSync('lib/partnerLeague.ts','utf8'), {module:ts.ModuleKind.CommonJS}), {exports:module.exports});
const {leagueStandings} = module.exports;
for (const [sets, points] of [ [[{a:6,b:0},{a:6,b:0}],[4,1]], [[{a:6,b:0},{a:0,b:6},{a:6,b:0}],[3,2]] ]) {
  const rows = leagueStandings({teams:[{id:'a',names:['A','B']},{id:'b',names:['C','D']}],matches:[{team_a:'a',team_b:'b',sets}]});
  assert.equal(rows.find(row=>row.id==='a').points, points[0]);
  assert.equal(rows.find(row=>row.id==='b').points, points[1]);
}
console.log('PASS: 4/3/2/1 pool scoring');

const {upcomingLeagueMatches} = module.exports;
const now = {date:'2027-01-02', time:'12:00'};
const game = {date:now.date, start_time:'12:00:00', team_a:'a', team_b:'b', confirmed:true, location:'Helsinge', court:'1'};
const pool = {id:'p', division:'open', number:1, teams:[{id:'a',names:['A','B']},{id:'b',names:['C','D']}]};
const excluded = [{confirmed:false}, {sets:[{a:6,b:0}]}, {date:'2027-01-01'}, {start_time:'11:59:00'}].map(change=>({...game,...change}));
assert.equal(upcomingLeagueMatches([{...pool,matches:excluded}],now).length,0);
const later = Array.from({length:21},(_,i)=>({...game,date:'2027-01-03',start_time:String(i).padStart(2,'0')+':00:00'})).reverse();
const upcoming = upcomingLeagueMatches([{...pool,matches:later},{...pool,id:'q',matches:[game]}],now);
assert.equal(upcoming.length,20);
assert.equal(upcoming[0].pool_id,'q');
assert.equal(upcoming[19].start_time,'18:00:00');
assert.equal(upcoming[0].home_names[0],'A');
console.log('PASS: TV schedule filters and orders the next 20 confirmed matches across pools');
