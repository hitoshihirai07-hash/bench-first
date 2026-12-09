const PUBLIC_BASE = 'https://pro-baseball-watch-guide.com/bench-first';

export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (
    url.hostname !== 'bench-first.pages.dev' ||
    request.headers.get('X-Bench-First-Proxy') === '1' ||
    !['GET', 'HEAD'].includes(request.method) ||
    /^\/google[0-9a-z]+\.html$/i.test(url.pathname)
  ) {
    return next();
  }

  const response = await next();
  if (response.ok && response.headers.get('Content-Type')?.includes('text/html')) {
    return new Response(null, {
      status: 301,
      headers: {
        Location: PUBLIC_BASE + url.pathname + url.search,
        'Cache-Control': 'no-store',
      },
    });
  }
  return response;
}
