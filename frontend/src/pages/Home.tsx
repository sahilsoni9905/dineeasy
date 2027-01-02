import { BellRing, Camera, ChartColumn, Check, LogIn, Mail, MessageCircle, Play, QrCode, ReceiptText, Repeat, Users } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import VideoGallery from '../components/VideoGallery'
import { useAuth } from '../lib/auth'
import type { Video } from '../lib/help'
import { track } from '../lib/site'
import './home.css'

const EMAIL = 'sonisahil9905@gmail.com'
const whatsapp = `https://wa.me/919304735742?text=${encodeURIComponent('Hello, I want to try DineEasy free for 45 days.')}`
const trial = `mailto:${EMAIL}?subject=${encodeURIComponent('DineEasy: 45 days free trial')}&body=${encodeURIComponent('Hello,\n\nI want to try DineEasy free for 45 days.\n\nRestaurant name:\nCity:\nPhone / WhatsApp:\n')}`

const PRICE = '₹949'
const included = ['Everything included, nothing locked', 'No card and no advance payment', 'We set it up with you', 'Do not like it? Pay nothing']

const benefits = [
  [QrCode, 'QR ordering', 'Customers scan the code on their table and order. No app, no name, no number.'],
  [BellRing, 'Instant alerts', 'See which table ordered what, the moment they confirm.'],
  [ReceiptText, 'Easy billing', 'Add GST or a discount, then print the bill or send it on WhatsApp.'],
  [Camera, 'Menu set up for you', 'Send photos of your menu and we type it in.'],
  [Repeat, 'Bring customers back', 'Save numbers on bills, see who has not visited lately and send an offer.'],
  [Users, 'Staff and salary', 'Give each person the right access. Track attendance and pay.'],
  [ChartColumn, 'Sales reports', 'Best-selling dishes, busy hours and daily sales.'],
  [MessageCircle, 'We are here to help', 'Short help videos and a support chat inside the app.'],
] as const

const steps = [
  ['Scan', 'The customer scans the QR on the table and your menu opens.'],
  ['Order', 'They pick dishes and tap Confirm. No need to call a waiter.'],
  ['Serve and bill', 'You see the table and dishes, serve, then bill and reset the table.'],
]

const screens = [
  ['menu', 'What your customer sees', 'Menu screen on a phone with dishes, prices and an order button'],
  ['tables', 'Every table at a glance', 'Table board showing which tables have orders'],
  ['bill', 'Bill in seconds', 'Bill screen with items, discount and GST'],
  ['customers', 'Who to invite back', 'List of customers who have not visited for 30 days, with WhatsApp buttons'],
  ['reports', 'Your day in numbers', 'Sales report on a phone'],
]

const questions = [
  ['Do my customers need to download an app?', 'No. The menu opens in their phone browser when they scan the QR.'],
  ['Do I need any special machine?', 'No. A phone or computer with internet is enough. A printer is only needed if you want paper bills.'],
  ['Does it collect payments?', 'No. You take payment the way you do today.'],
  ['How do I get an account?', 'Message us on WhatsApp. We create it, send your username and password, and help you set up.'],
  ['What happens after 45 days?', `If you like DineEasy, contact us to continue at ${PRICE} a month. If you do not, you pay nothing.`],
]

export default function Home() {
  const page = useRef<HTMLDivElement>(null)
  const laptop = useRef<HTMLDivElement>(null)
  const { user } = useAuth()
  const counted = useRef(false)
  const [videos, setVideos] = useState<Video[]>([])
  const [all, setAll] = useState(false)

  // The section stays hidden if there are no videos or they can't be fetched.
  useEffect(() => {
    fetch('/api/site/videos')
      .then((r) => (r.ok ? r.json() : []))
      .then((found) => Array.isArray(found) && setVideos(found))
      .catch(() => {})
  }, [])

  // Count the visit once we know it isn't someone already signed in.
  useEffect(() => {
    if (user !== null || counted.current) return
    counted.current = true
    track('view')
  }, [user])

  useEffect(() => {
    document.title = 'DineEasy: QR ordering and billing for restaurants'
    const hidden = page.current?.querySelectorAll('.reveal') ?? []
    // Without observer support everything is simply shown.
    if (!window.IntersectionObserver) return hidden.forEach((el) => el.classList.add('seen'))
    const watch = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add('seen'), watch.unobserve(e.target))), { threshold: 0.12 })
    hidden.forEach((el) => watch.observe(el))
    const stand = () => {
      const box = laptop.current?.getBoundingClientRect()
      if (box) laptop.current!.style.setProperty('--lean', String(Math.min(1, Math.max(0, (box.top - innerHeight * 0.2) / (innerHeight * 0.7)))))
    }
    stand()
    addEventListener('scroll', stand, { passive: true })
    return () => {
      watch.disconnect()
      removeEventListener('scroll', stand)
    }
  }, [])

  /** The phones turn a little towards the mouse. */
  const look = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--ry', `${((e.clientX - box.left) / box.width - 0.5) * 18}deg`)
    e.currentTarget.style.setProperty('--rx', `${(0.5 - (e.clientY - box.top) / box.height) * 12}deg`)
  }
  const rest = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.removeProperty('--rx')
    e.currentTarget.style.removeProperty('--ry')
  }

  return (
    <div ref={page} className="home min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#140d09]/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <a href="#top" className="font-display text-2xl font-semibold">Dine<span className="grad">Easy</span></a>
          <nav aria-label="Page" className="flex items-center gap-1 text-sm font-semibold">
            {[['#demo', 'Demo'], ['#features', 'Features'], ['#pricing', 'Pricing'], ['#screens', 'Screens'], ...(videos.length ? [['#videos', 'Videos']] : []), ['#contact', 'Contact']].map(([to, label]) => (
              <a key={to} href={to} className="hidden min-h-11 items-center px-3 text-orange-100/80 hover:text-white sm:flex">{label}</a>
            ))}
            <Link to="/login" className="glass flex min-h-11 items-center gap-2 rounded-xl px-4"><LogIn className="size-4" /> Sign in</Link>
          </nav>
        </div>
      </header>

      <main id="top">
        <p className="bg-gradient-to-r from-orange-600 to-amber-500 px-4 py-2.5 text-center text-sm font-bold text-white sm:text-base">⭐ Our software is used by 63+ restaurants</p>
        <section className="relative">
          <div className="glow -top-20 -left-24 size-96 bg-orange-600/40" />
          <div className="glow top-40 -right-24 size-80 bg-amber-500/25" />
          <div className="floor" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pt-12 pb-20 lg:grid-cols-2 lg:pt-20">
            <div className="text-center lg:text-left">
              <p className="glass inline-block rounded-full px-4 py-1.5 text-sm font-semibold text-amber-200">🎉 45 days completely free, then {PRICE} a month</p>
              <h1 className="mt-5 font-display text-4xl leading-tight font-semibold sm:text-5xl">Your tables take<br /><span className="grad">orders themselves.</span></h1>
              <p className="mx-auto mt-5 max-w-lg text-lg text-orange-100/80 lg:mx-0">Customers scan a QR and order in seconds. You see it at once. Billing, staff and repeat customers, all in one place.</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
                <Primary href={whatsapp} onClick={() => track('whatsapp')}>Start free for 45 days</Primary>
                <a href="#demo" className="glass flex min-h-13 items-center justify-center gap-2 rounded-2xl px-6 font-bold"><Play className="size-4" /> Watch the 2 minute video</a>
              </div>
              <ul className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-orange-100/80 lg:justify-start">
                {['No app to download', 'Easy to use', 'We help you set up'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5"><Check className="size-4 text-emerald-400" />{t}</li>
                ))}
              </ul>
            </div>

            <div className="stage mx-auto h-[25rem] w-full max-w-md sm:h-[34rem]" onPointerMove={look} onPointerLeave={rest}>
              <div className="stage-inner">
                <div className="layer top-12 left-0 w-[40%]" style={{ transform: 'translateZ(-90px) rotateY(28deg) rotateZ(-4deg)' }}>
                  <div className="phone float" style={{ animationDelay: '-2s' }}><img src="/shots/tables.webp" alt="" width={600} height={1231} /></div>
                </div>
                <div className="layer top-16 right-0 w-[40%]" style={{ transform: 'translateZ(-90px) rotateY(-28deg) rotateZ(4deg)' }}>
                  <div className="phone float" style={{ animationDelay: '-4s' }}><img src="/shots/bill.webp" alt="" width={600} height={1231} /></div>
                </div>
                <div className="layer top-0 left-1/2 w-[48%] -translate-x-1/2" style={{ transform: 'translateX(-50%) translateZ(50px)', translate: 'none' }}>
                  <div className="phone float"><img src="/shots/menu.webp" alt="A customer's phone showing the restaurant menu" width={600} height={1231} /></div>
                </div>
                <div className="layer bottom-6 left-5" style={{ transform: 'translateZ(140px)' }}>
                  <div className="toast flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-ink shadow-2xl" aria-hidden>
                    <span className="grid size-10 place-items-center rounded-full bg-orange-100"><BellRing className="size-5 text-brand-700" /></span>
                    <span><b className="block text-sm">New order from Table 4</b><span className="text-xs text-muted">1 Butter Chicken, 3 Naan</span></span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="demo" className="scroll-mt-20 px-4 py-10">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="font-display text-3xl font-semibold sm:text-4xl">See DineEasy in <span className="grad">2 minutes</span></h2>
            <p className="mt-2 text-orange-100/70">Your daily problems, and how we solve them. In Hinglish, turn the sound on.</p>
            {/* Nothing is downloaded until someone presses play. */}
            <video controls playsInline preload="none" poster="/dineeasy-poster.webp" aria-label="DineEasy video"
              className="mx-auto mt-6 aspect-[9/16] w-full max-w-[20rem] rounded-3xl border border-white/20 bg-black shadow-[0_40px_90px_-30px_rgb(249_115_22/0.6)]">
              <source src="/dineeasy-949.mp4" type="video/mp4" />
            </video>
          </div>
        </section>

        <Section id="how" title="Ordering in three steps">
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map(([title, about], i) => (
              <li key={title} className="reveal" style={{ transitionDelay: `${i * 120}ms` }}>
                <div className="glass tilt h-full rounded-3xl p-6">
                  <span className="grid size-12 place-items-center rounded-2xl bg-linear-to-br from-orange-500 to-amber-500 font-display text-2xl font-bold shadow-lg shadow-orange-900/50">{i + 1}</span>
                  <h3 className="mt-4 text-xl font-bold">{title}</h3>
                  <p className="mt-1 text-orange-100/75">{about}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="features" title="Everything your restaurant needs" about="One simple place to run your tables and grow.">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map(([Icon, title, about], i) => (
              <li key={title} className="reveal" style={{ transitionDelay: `${(i % 4) * 90}ms` }}>
                <div className="glass tilt h-full rounded-3xl p-5">
                  <Icon className="size-8 text-orange-400" />
                  <h3 className="mt-3 font-bold">{title}</h3>
                  <p className="mt-1 text-sm text-orange-100/75">{about}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="screens" title="See it on your phone" about="Real screens, shown with sample data. Swipe to see more.">
          <ul tabIndex={0} aria-label="App screens" className="strip -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {screens.map(([file, title, alt], i) => (
              <li key={file} className="reveal w-[62%] shrink-0 snap-center sm:w-56 lg:w-auto" style={{ transitionDelay: `${i * 90}ms` }}>
                <figure className="tilt">
                  <div className="phone"><img src={`/shots/${file}.webp`} alt={alt} loading="lazy" width={600} height={1231} /></div>
                  <figcaption className="mt-3 text-center text-sm font-semibold">{title}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
          <div ref={laptop} className="mx-auto mt-14 max-w-4xl">
            <div className="screen rounded-2xl border border-white/15 bg-[#2a1f1a] p-2 shadow-[0_60px_100px_-40px_rgb(249_115_22/0.45)] sm:p-3">
              <img src="/shots/desktop.webp" alt="Sales reports on a computer screen" loading="lazy" width={1400} height={875} className="w-full rounded-lg" />
            </div>
            <div className="mx-auto h-3 w-[108%] max-w-[100vw] -translate-x-[3.7%] rounded-b-2xl bg-linear-to-b from-[#6b564a] to-[#2a1f1a]" />
          </div>
        </Section>

        {videos.length > 0 && (
          <Section id="videos" title="Watch how it works" about="Short videos. Tap any question to play it.">
            {/* No scroll-in effect here: these arrive after the page has set that up. */}
            <VideoGallery videos={all ? videos : videos.slice(0, 6)} dark className="lg:grid-cols-3" />
            {videos.length > 6 && !all && (
              <button type="button" onClick={() => setAll(true)} className="glass mx-auto mt-6 flex min-h-12 items-center rounded-2xl px-6 font-bold">Show all {videos.length} videos</button>
            )}
          </Section>
        )}

        <Section id="pricing" title="Simple pricing" about="Just try it and see if you are comfortable with it.">
          <div className="reveal glass mx-auto max-w-md rounded-[2rem] border-2 border-amber-400/50 p-6 text-center sm:p-8">
            <p className="inline-block rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white">First 45 days completely free</p>
            <p className="mt-5 font-display text-6xl font-bold"><span className="grad">₹0</span></p>
            <p className="text-orange-100/80">for 45 days</p>
            <p className="mt-5 border-t border-white/10 pt-5 text-lg">then <b className="font-display text-3xl">{PRICE}</b> / month</p>
            <p className="mt-1 text-sm text-orange-100/70">Only if you like it and contact us to continue. We will not chase you.</p>
            <ul className="mt-5 space-y-2 text-left text-sm">
              {included.map((t) => (
                <li key={t} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />{t}</li>
              ))}
            </ul>
            <a href={whatsapp} onClick={() => track('whatsapp')} target="_blank" rel="noreferrer" className="mt-6 flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 font-bold text-white shadow-xl">
              <MessageCircle className="size-5 shrink-0" /> DM us for your username and password
            </a>
          </div>
        </Section>

        <Section title="Questions">
          <div className="mx-auto max-w-2xl space-y-3">
            {questions.map(([q, a]) => (
              <details key={q} className="glass reveal rounded-2xl px-5">
                <summary className="flex min-h-14 cursor-pointer items-center font-bold">{q}</summary>
                <p className="pb-4 text-orange-100/80">{a}</p>
              </details>
            ))}
          </div>
        </Section>

        <section id="contact" className="scroll-mt-20 px-4 pb-20">
          <div className="reveal relative mx-auto max-w-4xl overflow-hidden rounded-[2rem] bg-linear-to-br from-orange-600 via-orange-700 to-red-800 px-6 py-12 text-center shadow-2xl">
            <div className="glow -top-10 -right-10 size-60 bg-amber-300/40" />
            <h2 className="relative font-display text-3xl font-semibold sm:text-5xl">Try it free for 45 days</h2>
            <p className="relative mx-auto mt-3 max-w-md text-orange-50">DM us on WhatsApp for your username and password. We will set up your restaurant with you.</p>
            <a href={whatsapp} onClick={() => track('whatsapp')} target="_blank" rel="noreferrer" className="relative mt-7 mr-0 flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-7 font-bold text-white shadow-xl transition-transform hover:scale-105 sm:mr-3 sm:inline-flex">
              <MessageCircle className="size-5" /> WhatsApp us
            </a>
            <a href={trial} onClick={() => track('email')} className="relative mt-3 sm:mt-7 inline-flex min-h-13 items-center gap-2 rounded-2xl bg-white px-7 font-bold text-brand-800 shadow-xl transition-transform hover:scale-105">
              <Mail className="size-5" /> Email us to start
            </a>
            <p className="relative mt-4 text-sm">Contact: <a href={`mailto:${EMAIL}`} onClick={() => track('email')} className="inline-block min-h-6 font-bold break-all underline">{EMAIL}</a></p>
          </div>
        </section>
      </main>

      <a href={whatsapp} onClick={() => track('whatsapp')} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp" className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex min-h-14 min-w-14 items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 font-bold text-white shadow-2xl transition-transform hover:scale-105">
        <MessageCircle className="size-7" /><span className="hidden sm:inline">WhatsApp</span>
      </a>

      <footer className="border-t border-white/10 px-4 pb-24 pt-6 text-center text-sm text-orange-100/60">DineEasy · QR ordering and billing for restaurants</footer>
    </div>
  )
}

function Primary({ href, onClick, children }: { href: string; onClick: () => void; children: ReactNode }) {
  return (
    <a href={href} onClick={onClick} className="flex min-h-13 items-center justify-center rounded-2xl bg-linear-to-r from-orange-500 to-amber-500 px-7 font-bold text-[#1c0f06] shadow-lg shadow-orange-600/40 transition-transform hover:scale-105">
      {children}
    </a>
  )
}

function Section({ id, title, about, children }: { id?: string; title: string; about?: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
      <div className="reveal mb-8 text-center">
        <h2 className="font-display text-3xl font-semibold sm:text-4xl">{title}</h2>
        {about && <p className="mt-2 text-orange-100/70">{about}</p>}
      </div>
      {children}
    </section>
  )
}
