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
  const [interests] = useState([])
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
          <h1 className="font-display text-3xl font-extrabold">Looking for someone to chat with<
