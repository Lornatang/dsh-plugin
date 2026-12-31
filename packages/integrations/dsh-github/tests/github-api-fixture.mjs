// Test-only plugin loaded from the temporary DSH profile.
export const name = 'github-api-fixture'
export function apply(ctx) {
  ctx.effect(() => {
    const original = globalThis.fetch
    globalThis.fetch = async (url, init) => {
      if (String(url) === 'https://api.github.com/user') {
        if (new Headers(init.headers).get('authorization') !== 'Bearer testtoken') return new Response(null, { status: 401 })
        return Response.json({ login: 'octocat', id: 1 })
      }
      return original(url, init)
    }
    return () => { globalThis.fetch = original }
  })
}
