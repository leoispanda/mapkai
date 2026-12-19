export function retiredEmailLogin({ request }) {
  return new Response(request.method === "HEAD" ? null : JSON.stringify({
    error: "Email sign-in is no longer available.",
  }), {
    status: 410,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
