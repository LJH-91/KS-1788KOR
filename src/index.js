export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/kvk') {
      return Response.json({home:1788, away:1817, status:'수집 대기', updatedAt:null});
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env, ctx) {
    // KVK 3시간 단위 종합 자리. MightPulse 키 연결 후 수집 코드가 들어간다.
  }
};
