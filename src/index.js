
const HOME=1788, AWAY=1817;
const BOARDS=['personal_power','hero_total','single_hero','mystic_trial','master_power','pet_power','research_power'];
async function ensure(env){
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS kvk_snapshot (
    id INTEGER PRIMARY KEY CHECK(id=1), home INTEGER, away INTEGER,
    payload TEXT, updated_at TEXT)`).run();
}
async function board(env,kid,name){
  const key=String(env.MIGHTPULSE_API_KEY||'').trim().replace(/^["']|["']$/g,'');
  if(!key) throw new Error('키 없음: MIGHTPULSE_API_KEY가 비어 있음');
  const r=await fetch(`https://api.mightpulse.com/v1/kingdoms/${kid}/ranks?board=${name}&limit=30`,{
    headers:{Authorization:`Bearer ${key}`,'X-Api-Key':key}});
  if(!r.ok){ const t=(await r.text()).slice(0,120); throw new Error(name+' '+kid+' '+r.status+' '+t); }
  const d=await r.json();
  return d.rows||d.ranks||d.board?.rows||d.players||[];
}
async function collect(env){
  await ensure(env);
  const out={};
  for(const kid of [HOME,AWAY]){
    const people=new Map();
    for(const b of BOARDS){
      const rows=await board(env,kid,b);
      rows.forEach((row,i)=>{
        const key=String(row.uid||row.governor_id||row.nick_name);
        if(!people.has(key)) people.set(key,{uid:row.uid||null,governor_id:row.governor_id||null,name:row.nick_name||row.name||'-'});
        const p=people.get(key);
        p[b]=row.score??row.value??null;
        p[b+'_rank']=row.rank??i+1;
      });
    }
    out[kid]=[...people.values()].sort((a,b)=>(b.personal_power||0)-(a.personal_power||0)).slice(0,30);
  }
  const now=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO kvk_snapshot(id,home,away,payload,updated_at) VALUES(1,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET home=excluded.home,away=excluded.away,payload=excluded.payload,updated_at=excluded.updated_at`)
    .bind(HOME,AWAY,JSON.stringify(out),now).run();
  return {home:HOME,away:AWAY,status:'종합 완료',updatedAt:now,rows:out};
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==='/api/kvk'){
      await ensure(env);
      const row=await env.DB.prepare('SELECT home,away,payload,updated_at FROM kvk_snapshot WHERE id=1').first();
      if(row) return Response.json({home:row.home,away:row.away,status:'종합 완료',updatedAt:row.updated_at,rows:JSON.parse(row.payload||'{}')});
      try{ return Response.json(await collect(env)); }
      catch(e){ return Response.json({home:HOME,away:AWAY,status:'수집 실패: '+e.message,updatedAt:null,rows:{}}); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx){ ctx.waitUntil(collect(env)); }
};
