interface Env {
  ASSETS: Fetcher;
  DB?: D1Database;
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' }
});
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return json({ status: 'ok', service: 'AURORA-FX AI Research API', version: '0.1.0' });
    }
    if (url.pathname === '/api/research/summary') {
      return json({
        asset: 'XAUUSD',
        mode: 'historical_research',
        modules: ['regime_classification', 'volatility_analysis', 'anomaly_detection'],
        disclaimer: 'Research output only; not investment advice or a live trading signal.'
      });
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'API route not found' }, 404);
    return env.ASSETS.fetch(request);
  }
};
