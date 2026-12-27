
const HOME=1788, AWAY=1817, VER=5;
const BOARDS=['hero_total','single_hero','mystic_trial','master_power','pet_power','research_power'];
async function ensure(env){
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS kvk_snapshot (
    id INTEGER PRIMARY KEY CHECK(id=1), home INTEGER, away INTEGER,
    payload TEXT, updated_at TEXT)`).run();
}
async function api(env,path){
  const key=String(env.MIGHTPULSE_API_KEY||'').trim().replace(/^["']|["']$/g,'');
  if(!key) throw new Error('키 없음');
  const r=await fetch('https://api.mightpulse.com'+path,{headers:{Authorization:`Bearer ${key}`,'X-Api-Key':key}});
  if(!r.ok) throw new Error(path.split('?')[0]+' '+r.status);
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
  for(const b of BOARDS){
    const rows=await board(env,kid,b,100);
    rows.forEach((row,i)=>{
      const p=byUid.get(String(row.uid))||byGov.get(String(row.governor_id));
      if(p){ p[b]=row.score??row.value??null; p[b+'_rank']=row.rank??i+1; }
    });
  }
  return people;
}
async function collect(env){
  await ensure(env);
  const out={};
  out[HOME]=await collectKingdom(env,HOME);
  out[AWAY]=await collectKingdom(env,AWAY);
  const now=new Date().toISOString();
  const payload=JSON.stringify({v:VER,data:out});
  const stmt=env.DB.prepare("INSERT INTO kvk_snapshot(id,home,away,payload,updated_at) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET home=excluded.home,away=excluded.away,payload=excluded.payload,updated_at=excluded.updated_at");
  await stmt.bind(HOME,AWAY,payload,now).run();
  return {home:HOME,away:AWAY,status:'종합 완료',updatedAt:now,rows:out};
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname==='/api/kvk'){
      try{ await ensure(env); }catch(e){ return Response.json({home:HOME,away:AWAY,status:'DB 연결 실패: '+e.message,rows:{}}); }
      const row=await env.DB.prepare('SELECT home,away,payload,updated_at FROM kvk_snapshot WHERE id=1').first();
      let old=null;
      if(row){ try{ const p=JSON.parse(row.payload||'{}'); old=p.data||p; if(p.v===VER) return Response.json({home:row.home,away:row.away,status:'종합 완료',updatedAt:row.updated_at,rows:p.data}); }catch(e){} }
      try{ return Response.json(await collect(env)); }
      catch(e){ return Response.json({home:HOME,away:AWAY,status:'수집 실패: '+e.message+' · 1분 뒤 새로고침',updatedAt:row?row.updated_at:null,rows:old||{}}); }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx){ ctx.waitUntil(collect(env).catch(()=>{})); }
};
