export const config = { matcher: '/' };

export default function middleware(request: Request) {
  const url = new URL('/welcome/index.html', request.url);
  return new Response(null, {
    headers: { 'x-middleware-rewrite': url.toString() }
  });
}
