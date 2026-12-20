const LANGS = ['en','ar','es','fr','de','pt','ru','tr','hi','ur','id','ja','ko','zh','it','fa','bn','nl','pl','th','vi','sw']

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

async function isSignedIn(request, env) {
  const auth = request.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return false
  const r = await fetch(env.SUPABASE_URL + '/auth/v1/user', {
    headers: { Authorization: auth, apikey: env.SUPABASE_KEY },
  })
  return r.ok
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname === '/api/translate') {
      if (request.method !== 'POST') {
        if (url.searchParams.get('test') === '1') {
          try {
            const out = await env.AI.run('@cf/meta/m2m100-1.2b', {
              text: 'Hello, how are you?', source_lang: 'en', target_lang: 'ar',
            })
            return json({ ok: true, out })
          } catch (e) {
            return json({ ok: false, error: String((e && e.message) || e) }, 500)
          }
        }
        return json({ error: 'method' }, 405)
      }
      if (!(await isSignedIn(request, env))) return json({ error: 'auth' }, 401)

      let body
      try { body = await request.json() } catch { return json({ error: 'bad_json' }, 400) }
      const { text, from, to } = body || {}
      if (typeof text !== 'string' || !text.trim() || text.length > 500) return json({ error: 'bad_text' }, 400)
      if (!LANGS.includes(from) || !LANGS.includes(to)) return json({ error: 'bad_lang' }, 400)
      if (from === to) return json({ text })

      try {
        const out = await env.AI.run('@cf/meta/m2m100-1.2b', {
          text, source_lang: from, target_lang: to,
        })
        return json({ text: out.translated_text })
      } catch (e) {
        return json({ error: 'translate_failed', detail: String((e && e.message) || e) }, 502)
      }
    }

    return env.ASSETS.fetch(request)
  },
}
