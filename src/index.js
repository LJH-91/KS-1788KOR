export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/kvk') {
      return Response.json({home:1788, away:1817, status:'수집 대기', updatedAt:null});
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {}
};
