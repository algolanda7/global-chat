import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null

const LANGS = ['en','ar','es','fr','de','pt','ru','tr','hi','ur','id','ja','ko','zh','it','fa','bn','nl','pl','th','vi','sw']
const COUNTRY_CODES = [
  'SA','AE','OM','KW','QA','BH','JO','IQ','EG','LB','SY','YE','PS','MA','DZ','TN','LY','SD','SO','DJ','KM','MR',
  'US','CA','MX','BR','AR','CL','CO','PE','VE','EC','UY','PY','BO','GB','IE','FR','DE','ES','PT','IT','NL','BE',
  'CH','AT','SE','NO','DK','FI','PL','CZ','HU','RO','BG','GR','TR','RU','UA','BY','IN','PK','BD','LK','NP','ID',
  'MY','SG','TH','VN','PH','CN','JP','KR','TW','HK','AU','NZ','ZA','NG','KE','GH','ET','TZ','UG','IR','AF','AZ',
  'KZ','UZ','GE','AM','IL',
]
const INTERESTS = [
  { id: 'gaming', label: 'Gaming', icon: '🎮' },
  { id: 'tech', label: 'Tech', icon: '💻' },
  { id: 'culture', label: 'Culture', icon: '🎭' },
  { id: 'languages', label: 'Learning languages', icon: '🗣️' },
]
const REPORT_REASONS = ['Spam or ads', 'Harassment or hate', 'Sexual content', 'Seems under 18', 'Something else']

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
const countryName = (c) => { try { return regionNames.of(c) || c } catch { return c } }
const langName = (c) => { try { return new Intl.DisplayNames([c], { type: 'language' }).of(c) || c } catch { return c } }
const flagUrl = (c) => `https://flagcdn.com/w40/${String(c).toLowerCase()}.png`
const COUNTRIES = [...COUNTRY_CODES].sort((a, b) => countryName(a).localeCompare(countryName(b)))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function Flag({ code }) {
  return <img src={flagUrl(code)} alt="" className="h-4 w-6 rounded-sm object-cover shadow-sm" />
}

const GREETINGS = [
  { text: 'Hello!', code: 'GB', rot: '-rotate-3', shift: 'ml-0' },
  { text: 'مرحبا!', code: 'OM', rot: 'rotate-2', shift: 'ml-10' },
  { text: 'こんにちは!', code: 'JP', rot: '-rotate-2', shift: 'ml-4' },
  { text: '¡Hola!', code: 'MX', rot: 'rotate-3', shift: 'ml-14' },
]

function Bubble({ m }) {
  const [orig, setOrig] = useState(false)
  if (m.mine) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%]">
          <p className="whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-royal px-4 py-2 text-white">{m.text}</p>
          {m.translated && (
            <p className="mt-1 whitespace-pre-wrap break-words px-2 text-right text-xs text-ink/50">Sent as: {m.translated}</p>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="flex justify-start">
      <div className="max-w-[80%]">
        <p className="whitespace-pre-wrap break-words rounded-2xl rounded-bl-sm bg-white px-4 py-2 text-ink shadow-sm">{m.translated || m.text}</p>
        {m.translated && (
          <button onClick={() => setOrig((o) => !o)} className="mt-1 px-2 text-xs text-royal underline">
            {orig ? 'Hide original' : 'Show original'}
          </button>
        )}
        {orig && <p className="mt-1 whitespace-pre-wrap break-words px-2 text-xs text-ink/60">{m.text}</p>}
      </div>
    </div>
  )
}

async function translate(text, from, to) {
  if (!from || !to || from === to) return null
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const r = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ text, from, to }),
    })
    if (!r.ok) return null
    const j = await r.json()
    return typeof j.text === 'string' ? j.text.slice(0, 1000) : null
  } catch {
    return null
  }
}

export default function App() {
  const defaults = useMemo(() => {
    const parts = (navigator.language || 'en').split('-')
    const l = LANGS.includes(parts[0]) ? parts[0] : 'en'
    const c = parts[1] && COUNTRY_CODES.includes(parts[1].toUpperCase()) ? parts[1].toUpperCase() : 'US'
    return { l, c }
  }, [])

  const [screen, setScreen] = useState('home')
  const [lang, setLang] = useState(defaults.l)
  const [country, setCountry] = useState(defaults.c)
  const [interests, setInterests] = useState([])
  const [adult, setAdult] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [me, setMe] = useState(null)
  const [room, setRoom] = useState(null)
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [partnerLeft, setPartnerLeft] = useState(false)
  const [reporting, setReporting] = useState(false)

  const token = useRef(0)
  const chRef = useRef(null)
  const seen = useRef(false)
  const lastSent = useRef(0)
  const bottom = useRef(null)
  const taRef = useRef(null)

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, partnerLeft])

  // Realtime channel for the current room
  useEffect(() => {
    if (!room || !me) return
    seen.current = false
    const ch = supabase.channel('room:' + room.id, { config: { presence: { key: me } } })
    ch.on('broadcast', { event: 'msg' }, ({ payload }) => {
      setMessages((m) => [...m, {
        id: payload.id,
        mine: false,
        text: String(payload.text || '').slice(0, 500),
        translated: payload.translated ? String(payload.translated).slice(0, 1000) : null,
      }])
    })
      .on('broadcast', { event: 'leave' }, () => setPartnerLeft(true))
      .on('presence', { event: 'sync' }, () => {
        const others = Object.keys(ch.presenceState()).filter((k) => k !== me)
        if (others.length) seen.current = true
        else if (seen.current) setPartnerLeft(true)
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') await ch.track({ t: Date.now() })
      })
    chRef.current = ch
    return () => { supabase.removeChannel(ch); chRef.current = null }
  }, [room?.id, me])

  async function ensureUser() {
    const { data: { session } } = await supabase.auth.getSession()
    if (session) return session.user
    const { data, error: err } = await supabase.auth.signInAnonymously()
    if (err) throw err
    return data.user
  }

  async function enterRoom(roomId, myId) {
    const { data, error: err } = await supabase.from('rooms').select('*').eq('id', roomId).single()
    if (err) throw err
    const iAmA = data.user_a === myId
    setMessages([])
    setPartnerLeft(false)
    setReporting(false)
    setRoom({
      id: data.id,
      partnerLang: iAmA ? data.lang_b : data.lang_a,
      partnerCountry: iAmA ? data.country_b : data.country_a,
    })
    setScreen('chat')
  }

  async function startSearch() {
    setError('')
    setNotice('')
    setScreen('searching')
    const mine = ++token.current
    try {
      const user = await ensureUser()
      setMe(user.id)
      const { data: open } = await supabase.from('rooms').select('id').is('ended_at', null)
      for (const r of open || []) await supabase.rpc('end_room', { p_room: r.id })
      let fails = 0
      while (mine === token.current) {
        const { data, error: err } = await supabase.rpc('find_match', {
          p_language: lang, p_country: country, p_interests: interests,
        })
        if (err) {
          if (String(err.message).includes('fetch') && fails < 10) {
            fails++
            await sleep(2000)
            continue
          }
          throw err
        }
        fails = 0
        if (data) { await enterRoom(data, user.id); return }
        await sleep(1500)
      }
    } catch (e) {
      console.error(e)
      if (mine === token.current) {
        setError(String(e.message).includes('banned')
          ? 'This device was blocked after several reports.'
          : "Couldn't connect: " + (e.message || String(e)))
        setScreen('home')
      }
    }
  }

  async function stopSearch() {
    token.current++
    try { await supabase.rpc('leave_queue') } catch {}
    setScreen('home')
  }

  async function endChat(thenSearch) {
    const id = room?.id
    try { await chRef.current?.send({ type: 'broadcast', event: 'leave', payload: {} }) } catch {}
    if (id) { try { await supabase.rpc('end_room', { p_room: id }) } catch {} }
    setRoom(null)
    if (thenSearch) startSearch()
    else setScreen('home')
  }

  async function report(reason) {
    const id = room.id
    try { await supabase.rpc('report_user', { p_room: id, p_reason: reason }) } catch {}
    setRoom(null)
    setReporting(false)
    setNotice('Thanks. The person was reported and blocked, so you will not be matched again.')
    setScreen('home')
  }

  async function send(e) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || !chRef.current || partnerLeft) return
    const now = Date.now()
    if (now - lastSent.current < 800) return
    lastSent.current = now
    const id = crypto.randomUUID()
    const partnerLang = room?.partnerLang
    setMessages((m) => [...m, { id, mine: true, text, translated: null }])
    setDraft('')
    if (taRef.current) taRef.current.style.height = 'auto'
    const translated = await translate(text, lang, partnerLang)
    if (translated) setMessages((m) => m.map((x) => (x.id === id ? { ...x, translated } : x)))
    await chRef.current?.send({ type: 'broadcast', event: 'msg', payload: { id, text, translated, lang } })
  }

  if (!supabase) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center">
        <p className="max-w-sm text-lg">
          The site is not connected to its database yet. Add <b>VITE_SUPABASE_URL</b> and{' '}
          <b>VITE_SUPABASE_PUBLISHABLE_KEY</b> in Cloudflare, then deploy again.
        </p>
      </main>
    )
  }

  /* ---------- Searching ---------- */
  if (screen === 'searching') {
    return (
      <main className="grid h-dvh place-items-center bg-ink p-6 text-center text-white">
        <div>
          <div className="relative mx-auto mb-8 h-24 w-24">
            <span className="absolute inset-0 rounded-full bg-signal" style={{ animation: 'pulse-ring 1.8s ease-out infinite' }} />
            <span className="absolute inset-0 rounded-full bg-signal" style={{ animation: 'pulse-ring 1.8s ease-out .9s infinite' }} />
            <span className="absolute inset-4 grid place-items-center rounded-full bg-signal text-3xl">🌍</span>
          </div>
          <h1 className="font-display text-3xl font-extrabold">Looking for someone to chat with</h1>
          <p className="mt-2 text-white/70">This can take a minute. Keep this page open.</p>
          <button onClick={stopSearch} className="mt-8 rounded-full border border-white/30 px-6 py-3 font-medium hover:bg-white/10">
            Cancel
          </button>
        </div>
      </main>
    )
  }

  /* ---------- Chat ---------- */
  if (screen === 'chat' && room) {
    return (
      <main className="mx-auto flex h-dvh max-w-2xl flex-col bg-white shadow-xl">
        <header className="flex items-center gap-3 border-b border-ink/10 bg-ink px-4 py-3 text-white">
          <Flag code={room.partnerCountry} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-semibold leading-tight">{countryName(room.partnerCountry)}</p>
            <p className="truncate text-xs text-white/70">Says they are from here · writes in {langName(room.partnerLang)}</p>
          </div>
          <button onClick={() => setReporting(true)} className="rounded-full border border-white/30 px-3 py-2 text-sm hover:bg-white/10">
            Report
          </button>
          <button onClick={() => endChat(true)} className="rounded-full bg-signal px-5 py-2 text-sm font-bold text-ink hover:brightness-95">
            Next
          </button>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto bg-paper px-4 py-4">
          <p className="mx-auto max-w-xs rounded-xl bg-white px-3 py-2 text-center text-xs text-ink/60">
            Say hi! Write in your own language, it is translated automatically. Messages are not saved.
          </p>
          {messages.map((m) => <Bubble key={m.id} m={m} />)}
          {partnerLeft && (
            <div className="rounded-xl bg-white p-4 text-center shadow-sm">
              <p className="font-medium">The other person left.</p>
              <button onClick={() => endChat(true)} className="mt-3 rounded-full bg-signal px-5 py-2 font-bold">Find someone new</button>
            </div>
          )}
          <div ref={bottom} />
        </div>

        <form onSubmit={send} className="flex items-end gap-2 border-t border-ink/10 bg-white p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <textarea
            ref={taRef}
            value={draft}
            rows={1}
            onChange={(e) => {
              setDraft(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px'
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); send(e) }
            }}
            maxLength={500}
            disabled={partnerLeft}
            placeholder="Write in your own language"
            aria-label="Message"
            className="min-w-0 flex-1 resize-none rounded-2xl border border-ink/20 px-4 py-3 outline-none focus:border-royal"
          />
          <button disabled={!draft.trim() || partnerLeft} className="rounded-full bg-royal px-6 py-3 font-bold text-white disabled:opacity-40">
            Send
          </button>
        </form>

        {reporting && (
          <div className="fixed inset-0 z-10 grid place-items-end bg-ink/60 sm:place-items-center" onClick={() => setReporting(false)}>
            <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
              <h2 className="font-display text-xl font-extrabold">Why are you reporting them?</h2>
              <p className="mt-1 text-sm text-ink/60">They will be blocked and the chat ends.</p>
              <div className="mt-4 space-y-2">
                {REPORT_REASONS.map((r) => (
                  <button key={r} onClick={() => report(r)} className="block w-full rounded-xl border border-ink/15 px-4 py-3 text-left hover:border-coral hover:text-coral">
                    {r}
                  </button>
                ))}
              </div>
              <button onClick={() => setReporting(false)} className="mt-3 w-full py-2 text-sm text-ink/60">Cancel</button>
            </div>
          </div>
        )}
      </main>
    )
  }

  /* ---------- Home ---------- */
  const field = 'mt-1 w-full rounded-xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-royal'
  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center gap-10 px-5 py-10 md:grid-cols-2">
      <section>
        <h1 className="font-display text-5xl font-extrabold leading-[1.05] md:text-6xl">
          Talk to anyone, in any language.
        </h1>
        <p className="mt-4 max-w-md text-lg text-ink/70">
          You write in your language. They write in theirs. Press Start and meet someone new.
        </p>
        <div className="mt-8 hidden md:block" aria-hidden="true">
          {GREETINGS.map((g) => (
            <div key={g.text} className={`mb-3 flex w-fit items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow-md ${g.rot} ${g.shift}`}>
              <Flag code={g.code} />
              <span className="font-display text-xl font-semibold">{g.text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-ink/5">
        {notice && <p className="mb-4 rounded-xl bg-sea/20 p-3 text-sm">{notice}</p>}
        {error && <p className="mb-4 rounded-xl bg-coral/15 p-3 text-sm text-coral">{error}</p>}

        <label className="block text-sm font-medium">
          I write in
          <select value={lang} onChange={(e) => setLang(e.target.value)} className={field}>
            {LANGS.map((l) => <option key={l} value={l}>{langName(l)}</option>)}
          </select>
        </label>

        <label className="mt-4 block text-sm font-medium">
          My country
          <select value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
            {COUNTRIES.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
          </select>
        </label>

        <label className="mt-5 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-1 h-5 w-5 accent-royal" />
          <span>I am 18 or older and I will be respectful. Harassment and sexual content get you blocked.</span>
        </label>

        <button
          onClick={startSearch}
          disabled={!adult}
          className="mt-6 w-full rounded-full bg-signal py-4 font-display text-xl font-extrabold text-ink shadow-md hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Start
        </button>
        <p className="mt-3 text-center text-xs text-ink/50">No account needed. Messages are not stored.</p>
      </section>
    </main>
  )
}
