/**
 * Answers an address that is not a file. The app reads the address and shows the right screen,
 * so a page gets index.html. A missing script must not: a browser would keep the HTML
 * under the script's name, and the site would stay broken there.
 */
export function page(request: Request, assets: Fetcher): Promise<Response> | Response {
  const { pathname } = new URL(request.url)
  if (/\.\w+$/.test(pathname)) return new Response('Not found', { status: 404 })
  return assets.fetch(new Request(new URL('/', request.url), request))
}
