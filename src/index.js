async function ensure(env){
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS kvk_snapshot (
    id INTEGER PRIMARY KEY CHECK(id=1), home INTEGER, away INTEGER,
    payload TEXT, updated_at TEXT)`).run();
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/kvk') {
      await ensure(env);
      const row = await env.DB.prepare('SELECT home, away, payload, updated_at FROM kvk_snapshot WHERE id=1').first();
      if (!row) return Response.json({home:1788, away:1817, status:'수집 대기', updatedAt:null, rows:[]});
      return Response.json({home:row.home, away:row.away, status:'종합 완료', updatedAt:row.updated_at, rows:JSON.parse(row.payload||'[]')});
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) { await ensure(env); }
};
