
const HOME=1788, AWAY=1817, VER=3;
async function ensure(env){
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS kvk_snapshot (
    id INTEGER PRIMARY KEY CHECK(id=1), home INTEGER, away INTEGER,
    payload TEXT, updated_at TEXT)`).run();
}
function keyOf(env){ return String(env.MIGHTPULSE_API_KEY||'').trim().replace(/^["']|["']$/g,''); }
async function api(env,path){
  const key=keyOf(env);
  if(!key) throw new Error('키 없음: MIGHTPULSE_API_KEY가 비어 있음');
  const r=await fetch('https://api.mightpulse.com'+path,{headers:{Authorization:`Bearer ${key}`,'X-Api-Key':key}});
  if(!r.ok){ const t=(await r.text()).slice(0,120); throw new Error(path+' '+r.status+' '+t); }
  return r.json();
}
async function board(env,kid,name,limit){
  const d=await api(env,`/v1/kingdoms/${kid}/ranks?board=${name}&limit=${limit}`);
  return d.rows||d.ranks||d.board?.rows||d.players||[];
}
async function collectKingdom(env,kid){
  const personal=await board(env,kid,'personal_power',30);
  const people=personal.map((row,i)=>({uid:row.uid||null,governor_id:row.governor_id||null,
    name:row.nick_name||row.name||'-',personal_power:row.score??row.value??null,personal_power_rank:row.rank??i+1}));
  const byUid=new Map(people.map(p=>[String(p.uid),p]));
  const byGov=new Map(people.map(p=>[String(p.governor_id),p]));
  for(const b of ['single_hero','mystic_trial']){
    const rows=await board(env,kid,b,100);
    rows.forEach((row,i)=>{
      const p=byUid.get(String(row.uid))||byGov.get(String(row.governor_id));
      if(p){ p[b]=row.score??row.value??null; p[b+'_rank']=row.rank??i+1; }
    });
  }
  const ids=people.map(p=>p.governor_id).filter(Boolean);
  if(ids.length){
    const d=await api(env,`/v1/players/stats?ids=${ids.join(',')}`);
    const list=d.players||d.rows||[];
    const map={hero_total:'hero_total_power',research_power:'research_power',pet_power:'pet_power',master_power:'master_power'};
    for(const entry of list){
      const p=byGov.get(String(entry.governor_id))||byUid.get(String(entry.uid));
      if(!p||!entry.stats) continue;
      for(const [field,stat] of Object.entries(map)){
        const s=entry.stats[stat];
        if(s){ p[field]=s.value??null; p[field+'_rank']=s.rank??null; }
      }
    }
  }
  return people;
}
async function collect(env){
  await ensure(env);
  const out={};
  out[HOME]=await collectKingdom(env,HOME);
  out[AWAY]=await collectKingdom(env,AWAY);
  const now=new Date().toISOString();
  await env.DB.prepare(`INSERT INTO kvk_snapshot(id,home,away,payload,updated_at) VALUES(1,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET home=excluded.home,away=excluded.away,payload=excluded.payload,updated_at=excluded.updated_at`)
    .bind(HOME,AWAY,JSON.stringify({v:VER,data:out}),now).run();
  return {home:HOME,away:AWAY,status:'종합 완료',updatedAt:now,rows:out};
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==='/api/kvk'){
      await ensure(env);
      const row=await env.DB.prepare('SELECT home,away,payload,updated_at FROM kvk_snapshot WHERE id=1').first();
      if(row){
        try{
          const parsed=JSON.parse(row.payload||'{}');
          if(parsed.v===VER) return Response.json({home:row.home,away:row.away,status:'종합 완료',updatedAt:row.updated_at,rows:parsed.data});
        }catch(e){}
      }
      try{ return Response.json(await collect(env)); }
      catch(e){ return Response.json({home:HOME,away:AWAY,status:'수집 실패: '+e.message,updatedAt:null,rows:{}}); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx){ ctx.waitUntil(collect(env)); }
};
