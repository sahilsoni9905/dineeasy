import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { billTotals, changeQty, discountAmount, subtotal, type Line } from './lib/cart'
import { jpegPdf } from './lib/billPdf'
import type { Board, Order, OrderLine } from './lib/orders'
import { formatMoney } from './lib/money'
import { RequireRole } from './components/RequireRole'
import type { User } from './lib/api'
import { AuthProvider } from './lib/auth'
import { daysLeft, whatsappLink, type Shop } from './lib/admin'
import { fullWeek, type Profile } from './lib/profile'
import ProfileSection from './pages/ProfileSection'
import MenuSection from './pages/MenuSection'
import StaffSection from './pages/StaffSection'
import SalarySection from './pages/SalarySection'
import CustomersSection from './pages/CustomersSection'
import ReportsSection from './pages/ReportsSection'
import UsageSection from './pages/UsageSection'
import { ChatThread } from './components/ChatThread'
import { PlanWarning } from './components/PlanWarning'
import { MenuPhotos } from './components/MenuPhotos'
import HelpSection from './pages/HelpSection'
import AdminMenus from './pages/AdminMenus'
import Home from './pages/Home'
import { Announcements } from './components/Announcements'
import AdminNotices from './pages/AdminNotices'
import { merge } from './lib/chat'
import { billsCsv, csvCell, range } from './lib/reports'
import { fillMessage, ordinal } from './lib/customers'
import { addMonths } from './lib/payroll'
import { jobs, toggle } from './lib/staff'
import { TableSetup } from './components/TableSetup'
import { onlyWorksHere, tableLink } from './lib/qr'
import { moved, type Menu as MenuData } from './lib/menu'
import { fromMinor, toMinor } from './lib/money'
import Admin from './pages/Admin'
import Login from './pages/Login'
import Menu from './pages/Menu'
import Panel from './pages/Panel'

// No test may open a real connection.
beforeEach(() => vi.stubGlobal('WebSocket', FakeSocket))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const person = (over: Partial<User>): User => ({
  id: '1', username: 'u', name: '', role: 'owner', permissions: [], must_change_password: false, ...over,
})

/** Stands in for the live connection; `send` is what the server would push. */
class FakeSocket {
  static last: FakeSocket
  sent: string[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: () => void
  constructor() {
    FakeSocket.last = this
  }
  send(data: string) {
    this.sent.push(data)
  }
  close() {}
}

const line = (id: string, name: string, unit_price: number, quantity: number): OrderLine =>
  ({ id, menu_item_id: null, name, unit_price, quantity, options: [], note: '' })

/** A pretend restaurant with one busy and one free table. It remembers what was sent. */
function restaurantServer() {
  const order: Order = {
    id: 'o1', revision: 1, total: 0, unseen: false, sends: 1, opened_at: new Date().toISOString(), bill: null,
    lines: [line('l1', 'Dal Makhani', 21000, 1), { ...line('l2', 'Sweet Lassi', 8000, 2), note: 'less sweet' }],
  }
  const board: Board = {
    currency: 'INR', dishes: [{ name: 'Water', price: 2000 }],
    tables: [{ id: 't1', label: '1', order }, { id: 't2', label: '2', order: null }],
  }
  const sent: { method: string; url: string; body?: Record<string, unknown> }[] = []
  function answer(method: string, url: string, body?: Record<string, unknown>): Response {
    if (url === '/api/orders/board') {
      const open = board.tables[0].order
      if (open) open.total = open.lines.reduce((sum, l) => sum + l.unit_price * l.quantity, 0)
      return Response.json(board)
    }
    sent.push({ method, url, body })
    if (url.endsWith('/complete')) {
      board.tables[0].order = null
      return new Response(null, { status: 204 })
    }
    if (url.endsWith('/bill')) {
      const made = {
        ...body, id: 'b1', number: 7, public_token: 'tok', table_label: '1', lines: order.lines, subtotal: 37000, discount: 0,
        charges: (body!.charges as { name: string; percent: number }[]).map((c) => ({ ...c, amount: 0 })), total: 38850,
        paid: false, void: false, currency: 'INR', restaurant_name: 'Cafe One', logo_url: null, address: '', phone: null,
        created_at: new Date().toISOString(),
      }
      order.bill = made as unknown as Order['bill']
      return Response.json(made)
    }
    if (method === 'PATCH') Object.assign(order.lines.find((l) => url.endsWith(l.id))!, body)
    if (url.endsWith('/lines')) order.lines.push({ ...(body as unknown as OrderLine), id: 'l3', options: [], note: '' })
    order.revision++
    return Response.json(order)
  }
  return { order, board, sent, answer }
}

/** Pretend to be the server: `user` is who the sign-in cookie belongs to. */
function signedInAs(user: User | null, shop = restaurantServer()) {
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/api/auth/refresh' && user) return Response.json({ access_token: 't', user })
    if (user && url.startsWith('/api/orders')) return shop.answer(init.method!, url, init.body ? JSON.parse(init.body as string) : undefined)
    const detail = url === '/api/auth/login' ? 'Wrong username or password' : 'Please sign in'
    return Response.json({ detail }, { status: 401 })
  }))
  return shop
}

function appAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/panel" element={<RequireRole roles={['owner', 'staff']}><Panel /></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={['super_admin']}><p>Admin area</p></RequireRole>} />
          <Route path="/login" element={<Login />} />
          <Route path="/change-password" element={<p>Set your password</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('money and cart', () => {
  it('respects each currency’s decimal places', () => {
    expect(formatMoney(22000, 'INR', 'en-IN')).toBe('₹220')
    expect(formatMoney(1050, 'USD', 'en-US')).toBe('$10.50')
    expect(formatMoney(500, 'JPY', 'en-US')).toBe('¥500')
  })

  it('adds, totals, discounts and removes lines', () => {
    const chai = { id: 'c', name: 'Chai', price: 3000 }
    let lines = changeQty<Line>([], chai, 2)
    expect(subtotal(lines)).toBe(6000)
    expect(discountAmount(6000, 15)).toBe(900)
    lines = changeQty(lines, chai, -2)
    expect(lines).toEqual([])
  })
})

describe('bill', () => {
  it('counts visits in words', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '111th'])
  })

  it('takes the discount off before adding GST', () => {
    const totals = billTotals([{ id: 'a', name: 'A', price: 10000, qty: 2 }], 10, [{ id: 'g', name: 'GST', percent: 5 }])
    expect(totals).toMatchObject({ subtotal: 20000, discount: 2000, total: 18900 })
    expect(totals.charges[0].amount).toBe(900)
  })

})

describe('orders and billing', () => {
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const openTable = async (label = '1') => {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^Table ${label}`) }))
  }

  it('lets the owner change a price, add GST, bill and reset, in that order', async () => {
    const shop = signedInAs(person({}))
    appAt('/panel')
    await openTable()
    expect(screen.getByText('Note: less sweet')).toBeTruthy()
    type('Price of Dal Makhani', '200')
    fireEvent.blur(screen.getByLabelText('Price of Dal Makhani'))
    type('Item to add', 'Water')
    expect((screen.getByLabelText('Item price') as HTMLInputElement).value).toBe('20')
    click('Add')
    click('GST')
    type('GST percent', '5')
    type('Customer WhatsApp number (optional)', '+91 98765 43210')
    click('Complete and reset')
    await vi.waitFor(() => expect(shop.sent.at(-1)?.url).toBe('/api/orders/o1/complete'))
    expect(shop.sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      'PATCH /api/orders/o1/lines/l1', 'POST /api/orders/tables/t1/lines', 'POST /api/orders/o1/bill', 'POST /api/orders/o1/complete',
    ])
    expect(shop.sent[2].body).toEqual({ revision: 3, discount_percent: 0, charges: [{ name: 'GST', percent: 5 }], customer_phone: '+919876543210', marketing_consent: false })
    expect(shop.sent[3].body).toEqual({ revision: 3, paid: true })
    expect(await screen.findByRole('button', { name: /^Table 1\s*Free/ })).toBeTruthy()
  })

  it('says how often a number has come and offers a quick discount', async () => {
    const shop = signedInAs(person({}))
    const answer = fetch
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) =>
      url === '/api/customers/visits'
        ? Response.json({ name: '', visits: 4, last_visit_on: '2026-01-01', days_since: 12 })
        : answer(url, init)))
    appAt('/panel')
    await openTable()
    type('Customer WhatsApp number (optional)', '+919876543210')
    expect(await screen.findByText(/here for the 5th time/, {}, { timeout: 2000 })).toBeTruthy()
    expect(screen.getByText('Last visit: 12 days ago')).toBeTruthy()
    click('10%')
    expect((screen.getByLabelText('Discount %') as HTMLInputElement).value).toBe('10')
    expect(shop.sent).toEqual([])
  })

  it('offers the coupon a number has, and takes it off the total', async () => {
    const shop = signedInAs(person({}))
    const answer = fetch
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/customers/visits') return Response.json({ name: '', visits: 0, last_visit_on: null, days_since: null })
      if (url === '/api/coupons/check') return Response.json([{ code: 'AB7K2M', amount: 10000, use_min: 0, expires_on: '2999-01-01', status: 'active' }])
      return answer(url, init)
    }))
    appAt('/panel')
    await openTable()
    type('Customer WhatsApp number (optional)', '+919876543210')
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }, { timeout: 2000 }))
    expect(screen.getByRole('button', { name: 'Remove coupon' })).toBeTruthy()
    click('Make bill to print or send')
    await vi.waitFor(() => expect(shop.sent.at(-1)?.body).toMatchObject({ coupon_code: 'AB7K2M' }))
  })

  it('offers print, PDF and WhatsApp once the bill is made', async () => {
    signedInAs(person({}))
    appAt('/panel')
    await openTable()
    type('Customer WhatsApp number (optional)', '+919876543210')
    click('Make bill to print or send')
    const link = (await screen.findByRole('link', { name: 'WhatsApp' })) as HTMLAnchorElement
    expect(link.href).toContain('https://wa.me/919876543210?text=')
    expect(decodeURIComponent(link.href)).toContain('/b/tok')
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'PDF' })).toBeTruthy()
    click('GST') // still the same bill until a percentage is typed
    type('GST percent', '5')
    expect(screen.getByRole('button', { name: 'Update bill to print or send' })).toBeTruthy()
  })

  it('announces an order that arrives while the panel is open', async () => {
    const shop = signedInAs(person({}))
    shop.board.tables[0].order = null
    appAt('/panel')
    await screen.findByRole('button', { name: /^Table 1\s*Free/ })
    expect(FakeSocket.last.sent).toEqual([])
    FakeSocket.last.onopen!()
    expect(FakeSocket.last.sent).toEqual(['t'])
    shop.board.tables[0].order = { ...shop.order, unseen: true }
    FakeSocket.last.onmessage!({ data: 'changed' })
    expect(await screen.findByText('New order from table 1')).toBeTruthy()
    expect(document.title).toBe('(1) New order')
    fireEvent.click(screen.getByText('New order from table 1'))
    await vi.waitFor(() => expect(shop.sent.map((s) => s.url)).toContain('/api/orders/o1/seen'))
  })

  it('gives staff a view of the current order with nothing to change or reset', async () => {
    signedInAs(person({ role: 'staff', permissions: ['view_orders'] }))
    appAt('/panel')
    const table = await screen.findByRole('button', { name: /^Table 1/ })
    expect(table.textContent).toContain('3 items')
    expect((screen.getByRole('button', { name: /^Table 2/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(table)
    expect(screen.getByText('Dal Makhani')).toBeTruthy()
    expect(screen.getByText('3 items in total')).toBeTruthy()
    for (const name of [/reset/i, /^Add/, /^Remove/, 'GST', /bill/i, /cancel/i]) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('spinbutton')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull()
  })
})

describe('bill PDF', () => {
  it('is a PDF whose table of contents points at each object', () => {
    const text = new TextDecoder('latin1').decode(jpegPdf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 640, 1280))
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/MediaBox [0 0 226.77 453.54]')
    const offsets = [...text.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]))
    offsets.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true))
    expect(text.slice(Number(text.match(/startxref\n(\d+)/)![1])).startsWith('xref')).toBe(true)
  })
})

describe('diner page after scanning', () => {
  const dish = { id: 'd', category_id: 'c', description: '', photo_url: null, sizes: [], addons: [], sold_out: false }
  const data = {
    restaurant_name: 'Cafe One', logo_url: null, cover_url: null, is_open: false, table_label: '4', currency: 'INR',
    categories: [{ id: 'c', name: 'Snacks', items: [
      { ...dish, id: '1', name: 'Samosa', price: 2000, is_veg: true },
      { ...dish, id: '2', name: 'Chicken Roll', price: 9000, is_veg: false, sold_out: true },
      { ...dish, id: '3', name: 'Pizza', price: 15000, is_veg: true, sizes: [{ name: 'Small', price: 15000 }, { name: 'Large', price: 30000 }] },
    ] }],
  }
  const openAt = (token: string) =>
    render(<MemoryRouter initialEntries={[`/t/${token}`]}><Routes><Route path="/t/:token" element={<Menu />} /></Routes></MemoryRouter>)

  /** Serve the menu; record what is sent. */
  function diner(open = true, reply: () => Response = () => Response.json({ table_label: '4' }, { status: 201 })) {
    const sent: { url: string; body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ ...data, is_open: open })
      sent.push({ url, body: JSON.parse(init.body as string) })
      return reply()
    }))
    return sent
  }

  it('orders with options and a note, asking for nothing else', async () => {
    const sent = diner()
    openAt('abc')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Samosa' }))
    click('Add one Samosa')
    click('Choose Pizza')
    fireEvent.click(screen.getByLabelText(/Large/))
    click(/^Add · ₹300/)
    click(/View order/)
    expect(screen.queryByLabelText(/name|phone/i, { selector: 'input[type=tel]' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Note for Samosa'), { target: { value: 'no chutney' } })
    click('Confirm order')
    expect(await screen.findByText(/your order for table 4/)).toBeTruthy()
    expect(sent[0].url).toBe('/api/public/tables/abc/orders')
    expect(sent[0].body.items).toEqual([
      { item_id: '1', quantity: 2, size: null, addons: [], note: 'no chutney' },
      { item_id: '3', quantity: 1, size: 'Large', addons: [], note: '' },
    ])
  })

  it('keeps the cart and the same request id when sending fails', async () => {
    const sent = diner(true, () => Response.json({ detail: 'Samosa is sold out. Please remove it.' }, { status: 409 }))
    openAt('abc')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Samosa' }))
    click(/View order/)
    click('Confirm order')
    expect((await screen.findByRole('alert')).textContent).toContain('sold out')
    click('Confirm order')
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1].body.request_id).toBe(sent[0].body.request_id)
  })

  it('takes no orders while closed, and filters the menu', async () => {
    diner(false)
    openAt('abc')
    expect(await screen.findByText('Closed now')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add Samosa' })).toBeNull()
    expect(screen.getByText('Sold out')).toBeTruthy()
    expect(screen.getByText(/Small ₹150 · Large ₹300/)).toBeTruthy()
    click('Veg only')
    expect(screen.queryByText('Chicken Roll')).toBeNull()
  })

  it('sends feedback with a star rating', async () => {
    const sent = diner()
    openAt('abc')
    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    const send = screen.getByRole('button', { name: 'Send feedback' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    click('4 stars')
    fireEvent.click(send)
    await screen.findByText('Your feedback helps us do better.')
    expect(sent[0]).toEqual({ url: '/api/public/tables/abc/feedback', body: { rating: 4, comment: '', name: '' } })
  })

  it('explains a code that no longer works', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ detail: 'This QR code does not work any more.' }, { status: 404 })))
    openAt('old')
    expect((await screen.findByRole('alert')).textContent).toContain('does not work any more')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('access', () => {
  it('sends visitors to sign in', async () => {
    signedInAs(null)
    appAt('/admin')
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy()
  })

  it('keeps an owner out of Super Admin', async () => {
    signedInAs(person({}))
    appAt('/admin')
    expect(await screen.findByRole('heading', { name: 'Tables' })).toBeTruthy()
    expect(screen.queryByText('Admin area')).toBeNull()
  })

  it('forces a temporary password to be changed', async () => {
    signedInAs(person({ must_change_password: true }))
    appAt('/panel')
    expect(await screen.findByText('Set your password')).toBeTruthy()
  })

  it('shows staff only what they are allowed to see', async () => {
    signedInAs(person({ role: 'staff', permissions: ['view_orders'] }))
    appAt('/panel')
    await screen.findByRole('heading', { name: 'Tables' })
    expect(screen.queryByRole('button', { name: 'Customers' })).toBeNull()
  })

  it('shows why sign-in failed', async () => {
    signedInAs(null)
    appAt('/login')
    fireEvent.change(await screen.findByLabelText('Username'), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'y' } })
    click('Sign in')
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong username or password')
  })
})

describe('super admin', () => {
  const shop: Shop = {
    id: 's1', name: 'Cafe One', slug: 'cafe-one', state: 'active', status: 'active', plan_expires_on: null,
    phone: '+919876543210', country: 'IN', currency: 'INR', timezone: 'Asia/Kolkata', created_at: '2026-12-31T00:00:00Z',
    owner_name: '', owner_username: 'cafe-one', owner_signed_in_once: false,
  }

  /** A pretend server that remembers what was sent to it. */
  function server(shops: Shop[]) {
    const sent: { method: string; url: string; body?: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined })
      if (url === '/api/auth/refresh') return Response.json({ access_token: 't', user: person({ role: 'super_admin' }) })
      if (init.method === 'POST') return Response.json({ username: 'new-place', temporary_password: 'abc123defg', restaurant: { ...shop, name: 'New Place' } })
      return Response.json(shops)
    }))
    return sent
  }

  const open = () => render(<MemoryRouter><AuthProvider><Admin /></AuthProvider></MemoryRouter>)

  it('creates a restaurant and shows the login to send', async () => {
    const sent = server([])
    open()
    await screen.findByText('No restaurants yet. Add your first one.')
    click('Add restaurant')
    fireEvent.change(screen.getByLabelText('Restaurant name'), { target: { value: 'New Place' } })
    click('Create restaurant')
    expect((await screen.findByText(/Temporary password: abc123defg/)).textContent).toContain('Username: new-place')
    const body = sent.find((s) => s.method === 'POST' && s.url === '/api/admin/restaurants')?.body
    expect(body).toMatchObject({ name: 'New Place', phone: null, plan_expires_on: null })
  })

  it('will not delete until the name is typed', async () => {
    server([shop])
    open()
    await screen.findByRole('heading', { name: 'Overview' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Restaurants' })[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Cafe One' }))
    click('Delete restaurant')
    const remove = screen.getByRole('button', { name: 'Delete forever' }) as HTMLButtonElement
    expect(remove.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/to confirm/), { target: { value: 'Cafe One' } })
    expect(remove.disabled).toBe(false)
  })

  it('counts plan days and builds the WhatsApp link', () => {
    expect(daysLeft('2027-01-07', new Date(2026, 11, 31, 23, 0))).toBe(7)
    expect(whatsappLink('+919876543210', 'a b')).toBe('https://wa.me/919876543210?text=a%20b')
  })
})

describe('restaurant profile', () => {
  const profile: Profile = {
    name: 'Cafe One', slug: 'cafe-one', description: '', logo_url: null, cover_url: null, gallery_urls: [], address: '',
    map_url: null, phone: null, hours: [], is_open: true, country: 'IN', currency: 'INR', timezone: 'Asia/Kolkata',
  }

  it('saves the switch and the details', async () => {
    const sent: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'PATCH') sent.push(JSON.parse(init.body as string))
      return Response.json({ ...profile, ...sent.at(-1) })
    }))
    render(<ProfileSection onSaved={() => {}} />)
    fireEvent.click(await screen.findByRole('switch', { name: 'Open for orders' }))
    await screen.findByText('We are closed')
    expect(sent[0]).toEqual({ is_open: false })

    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '12 MG Road' } })
    click('Save profile')
    await screen.findByText('Saved')
    expect(sent[1]).toMatchObject({ address: '12 MG Road', phone: null, map_url: null })
    expect(sent[1].hours).toHaveLength(7)
  })

  it('always lists all seven days', () => {
    const week = fullWeek([{ day: 6, opens: '10:00', closes: '12:00', closed: true }])
    expect(week.map((h) => h.day)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(week[6].closed).toBe(true)
  })
})

describe('menu management', () => {
  const item = {
    id: 'i1', category_id: 'c1', name: 'Momos', description: '', price: 12000, photo_url: null,
    is_veg: true, sizes: [], addons: [], sold_out: false,
  }
  const data: MenuData = { currency: 'INR', categories: [{ id: 'c1', name: 'Snacks', items: [item] }] }

  function server() {
    const sent: { method: string; url: string; body?: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json(data)
      sent.push({ method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined })
      return Response.json(item)
    }))
    return sent
  }
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

  it('adds a dish with sizes and an add-on', async () => {
    const sent = server()
    render(<MenuSection />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add dish to Snacks' }))
    type('Dish name', 'Pizza')
    click('Non-veg')
    click('Add size')
    type('Size 1 name', 'Small')
    type('Size 1 price', '199.50')
    click('Add add-on')
    type('Add-on 1 name', 'Cheese')
    type('Add-on 1 price', '40')
    expect(screen.queryByLabelText('Price (INR)')).toBeNull()
    click('Add dish')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({ method: 'POST', url: '/api/menu/items' })
    expect(sent[0].body).toMatchObject({
      name: 'Pizza', category_id: 'c1', is_veg: false,
      sizes: [{ name: 'Small', price: 19950 }], addons: [{ name: 'Cheese', price: 4000 }],
    })
  })

  it('marks sold out, and asks before deleting', async () => {
    const sent = server()
    render(<MenuSection />)
    fireEvent.click(await screen.findByLabelText('Sold out'))
    await vi.waitFor(() => expect(sent[0]?.body).toEqual({ sold_out: true }))
    click('Delete Momos')
    expect(sent).toHaveLength(1)
    click('Delete')
    await vi.waitFor(() => expect(sent[1]).toMatchObject({ method: 'DELETE', url: '/api/menu/items/i1' }))
  })

  it('moves entries and converts prices for each currency', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(moved(list, 2, -1)).toEqual(['a', 'c', 'b'])
    expect(moved(list, 0, -1)).toEqual(['a', 'b', 'c'])
    expect([toMinor('12.5', 'INR'), toMinor('500', 'JPY'), toMinor('1.250', 'KWD')]).toEqual([1250, 500, 1250])
    expect(fromMinor(1250, 'KWD')).toBe('1.25')
  })
})

describe('tables and QR codes', () => {
  it('builds the link a code contains', () => {
    expect(tableLink('abc', 'http://192.168.1.5:5173/')).toBe('http://192.168.1.5:5173/t/abc')
    expect(onlyWorksHere('http://localhost:5173')).toBe(true)
    expect(onlyWorksHere('http://192.168.1.5:5173')).toBe(false)
  })

  it('lists codes and asks before replacing one', async () => {
    const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      sent.push(`${init.method} ${url}`)
      return Response.json([{ id: 't1', label: '1', qr_token: 'abc' }])
    }))
    render(<TableSetup restaurantName="Cafe One" />)
    expect(await screen.findByRole('img', { name: 'QR code for table 1' })).toBeTruthy()
    click('New code for table 1')
    expect(sent).toEqual(['GET /api/tables'])
    click('Create new code')
    await vi.waitFor(() => expect(sent).toContain('POST /api/tables/t1/new-qr'))
  })
})

describe('staff', () => {
  it('keeps permissions sensible, and waiters can only look', () => {
    expect(jobs.Waiter).toEqual(['view_orders'])
    expect(toggle([], 'give_discounts').sort()).toEqual(['give_discounts', 'make_bills', 'view_orders'])
    expect(toggle(['view_orders', 'make_bills', 'give_discounts', 'edit_menu'], 'view_orders')).toEqual(['edit_menu'])
  })

  it('creates a waiter login and shows it once', async () => {
    let body: unknown
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json([])
      body = JSON.parse(init.body as string)
      return Response.json({ username: 'ravi', temporary_password: 'abc123defg' })
    }))
    render(<StaffSection restaurantName="Cafe One" />)
    await screen.findByText(/No staff yet/)
    click('Add staff')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ravi' } })
    click('Create login')
    expect((await screen.findByText(/Temporary password: abc123defg/)).textContent).toContain('Username: ravi')
    expect(body).toEqual({ name: 'Ravi', job: 'Waiter', username: '', permissions: ['view_orders'] })
  })
})

describe('salary', () => {
  const salary = {
    wage: 3000000, wage_type: 'monthly' as const, currency: 'INR', present: 0, half_day: 0, absent: 0, leave: 0,
    base: 3000000, bonus: 0, deductions: 0, advance: 0, net: 3000000, entries: [], paid_at: null,
  }
  function server() {
    const now = new Date()
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const sent: { method: string; url: string; body?: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') {
        const asked = url.split('month=')[1]
        return Response.json({
          month: asked, today: `${month}-15`, currency: 'INR', days: 30, logins: [],
          people: [{ id: 'e1', name: 'Asha', job_title: 'Cook', phone: '+919876543210', wage_type: 'monthly', wage: 3000000, joined_on: '2025-01-01', is_active: true, attendance: {}, salary }],
        })
      }
      sent.push({ method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined })
      return new Response(null, { status: 204 })
    }))
    return { sent, month }
  }

  it('marks attendance for the day', async () => {
    const { sent, month } = server()
    render(<SalarySection restaurantName="Cafe One" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Absent' }))
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({ method: 'PUT', url: '/api/payroll/attendance', body: { day: `${month}-15`, marks: [{ employee_id: 'e1', status: 'absent' }] } })
  })

  it('records an advance and marks the shown amount as paid', async () => {
    const { sent, month } = server()
    render(<SalarySection restaurantName="Cafe One" />)
    await screen.findByRole('button', { name: 'Absent' })
    click('Pay')
    fireEvent.click(screen.getByRole('button', { name: /^Asha/ }))
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '500' } })
    click('Add')
    await vi.waitFor(() => expect(sent[0]?.body).toEqual({ kind: 'advance', amount: 50000, note: '' }))
    click(/^Mark .* as paid$/)
    await vi.waitFor(() => expect(sent[1]?.url).toBe(`/api/payroll/e1/${month}/pay?net=3000000`))
    expect(decodeURIComponent(screen.getByRole<HTMLAnchorElement>('link', { name: 'WhatsApp' }).href)).toContain('Cafe One: payslip')
  })

  it('steps across years', () => {
    expect([addMonths('2026-01', -1), addMonths('2026-12', 1)]).toEqual(['2025-12', '2027-01'])
  })
})

describe('customer follow-up', () => {
  const base = { marketing_consent: true, visits: 3, last_visit_on: '2026-11-01', days_since: 45, messaged_on: null, messaged_since_visit: false }
  const data = {
    settings: { days: 30, percent: 15, message: 'Hi {name}, {discount}% off at {restaurant}' },
    customers: [
      { ...base, id: '1', name: 'Priya', phone: '+919800000001' },
      { ...base, id: '2', name: '', phone: '+919800000002', marketing_consent: false },
      { ...base, id: '3', name: 'Karan', phone: '+919800000003', messaged_on: '2026-12-20', messaged_since_visit: true },
      { ...base, id: '4', name: 'Recent', phone: '+919800000004', days_since: 2 },
    ],
  }
  function server() {
    const sent: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json(data)
      sent.push(`${init.method} ${url}`)
      return new Response(null, { status: 204 })
    }))
    return sent
  }

  it('lists who is away, and offers WhatsApp only with agreement', async () => {
    const sent = server()
    render(<CustomersSection restaurantName="Cafe One" isOwner />)
    const link = await screen.findByRole<HTMLAnchorElement>('link', { name: 'Message Priya on WhatsApp' })
    expect(decodeURIComponent(link.href)).toBe('https://wa.me/919800000001?text=Hi Priya, 15% off at Cafe One')
    expect(screen.queryByText('Recent')).toBeNull()
    expect(screen.getByText('Not agreed to offers')).toBeTruthy()
    expect(screen.getAllByRole('link')).toHaveLength(1)
    click('Message Karan again') // a second tap is needed
    expect(screen.getByRole('link', { name: 'Message Karan on WhatsApp' })).toBeTruthy()
    link.addEventListener('click', (e) => e.preventDefault())
    fireEvent.click(link)
    await vi.waitFor(() => expect(sent).toEqual(['POST /api/customers/1/messaged']))
    click('Everyone (4)')
    expect(screen.getByText('Recent')).toBeTruthy()
  })

  it('lets only the owner change the message, with a preview', async () => {
    server()
    render(<CustomersSection restaurantName="Cafe One" isOwner={false} />)
    await screen.findByText('Priya')
    expect(screen.queryByRole('button', { name: 'Offer message' })).toBeNull()
  })

  it('fills in the message safely', () => {
    expect(fillMessage({ message: '{name} {name} {restaurant}', percent: 5 }, '', '$& Cafe')).toBe('there there $& Cafe')
  })
})

describe('reports and usage', () => {
  it('works out periods from the restaurant’s date', () => {
    expect(range('today', '2026-03-01')).toEqual({ start: '2026-03-01', end: '2026-03-01' })
    expect(range('7', '2026-03-01')).toEqual({ start: '2026-02-23', end: '2026-03-01' })
    expect(range('last-month', '2026-03-15')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(range('month', '2026-03-15').start).toBe('2026-03-01')
  })

  it('writes a spreadsheet that cannot run formulas', () => {
    expect(csvCell('=2+2')).toBe("'=2+2")
    expect(csvCell('a, "b"')).toBe('"a, ""b"""')
    expect(csvCell(-5)).toBe('-5')
    const csv = billsCsv([{ number: 1, day: '2026-01-02', time: '10:00', table: '1', items: '1 x Chai', currency: 'INR', subtotal: 3000, discount: 0, charges: 150, total: 3150, paid: true }])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('1,2026-01-02,10:00,1,1 x Chai,INR,30,0,1.5,31.5,Yes')
  })

  it('shows totals, and the same values as a table', async () => {
    const report = {
      currency: 'INR', start: '2026-12-02', end: '2026-12-31', today: '2026-12-31',
      totals: { sales: 38800, bills: 2, average: 19400, discount: 3200, unpaid: 10000, unpaid_bills: 1, qr_orders: 4, cancelled: 1, other_currency_bills: 0 },
      days: [{ day: '2026-12-30', sales: 0, bills: 0 }, { day: '2026-12-31', sales: 38800, bills: 2 }],
      items: [{ name: 'Dosa', quantity: 4, amount: 40000 }], hours: Array.from({ length: 24 }, (_, h) => (h === 13 ? 2 : 0)),
      customers: { known: 1, returning: 1 },
    }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(report)))
    render(<ReportsSection />)
    expect(await screen.findByText('Dosa')).toBeTruthy()
    expect(screen.getByText(/4 sold/)).toBeTruthy()
    expect(screen.getByText('2 orders')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Show table' })[0])
    expect(screen.getByRole('table', { name: 'Sales by day' }).textContent).toContain('388')
  })

  it('compares restaurants and opens one', async () => {
    const days = [{ day: '2026-12-31', qr_orders: 5, bills: 2 }]
    const shop = { state: 'active', currency: 'INR', sales: 100, menu_items: 7, tables: 3, staff: 1, customers: 2, last_used_on: '2026-12-31', days }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      days, qr_orders: 5, bills: 11, restaurants_used: 2,
      restaurants: [{ ...shop, id: 'a', name: 'Alpha', qr_orders: 5, bills: 2 }, { ...shop, id: 'b', name: 'Beta', qr_orders: 0, bills: 9 }],
    })))
    render(<UsageSection />)
    const names = () => screen.getAllByRole('button', { name: /^(Alpha|Beta)/ }).map((b) => b.textContent)
    await screen.findByText('2 of 2')
    expect(names()).toEqual(['Alpha5', 'Beta0'])
    click('Bills')
    expect(names()).toEqual(['Beta9', 'Alpha2'])
    click(/^Alpha/)
    expect(screen.getByRole('dialog', { name: 'Alpha' }).textContent).toContain('Menu items7')
  })
})

describe('support chat', () => {
  const message = (id: string, from_admin: boolean, text: string, seen = false) =>
    ({ id, from_admin, text, image_url: null, seen, created_at: '2026-12-31T10:00:00Z' })

  function server() {
    const sent: { url: string; body?: unknown }[] = []
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json({ more: false, messages: [message('1', false, 'Help', true), message('2', true, 'Sure 👍')] })
      sent.push({ url, body: init.body })
      return url.includes('/seen') ? new Response(null, { status: 204 }) : Response.json(message('3', false, 'Thanks 🙏'), { status: 201 })
    }))
    return sent
  }

  it('marks replies seen, adds emoji and sends', async () => {
    const sent = server()
    render(<ChatThread base="/chat" fromAdmin={false} title="Support chat" />)
    expect(await screen.findByText('Sure 👍')).toBeTruthy()
    await vi.waitFor(() => expect(sent.map((s) => s.url)).toEqual(['/api/chat/seen?upto=2']))
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Thanks ' } })
    click('Emoji')
    click('🙏')
    fireEvent.click(send)
    await screen.findByText('Thanks 🙏')
    expect((sent[1].body as FormData).get('text')).toBe('Thanks 🙏')
    await vi.waitFor(() => expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe(''))
  })

  it('refuses a video', async () => {
    server()
    render(<ChatThread base="/chat" fromAdmin={false} title="Support chat" />)
    fireEvent.change(screen.getByLabelText('Photo file'), { target: { files: [new File(['x'], 'v.mp4', { type: 'video/mp4' })] } })
    expect(screen.getByRole('alert').textContent).toBe('Only photos can be sent.')
  })

  it('keeps messages in order without repeats', () => {
    const merged = merge([message('2', true, 'b'), message('1', false, 'a')], [message('2', true, 'b', true), message('3', false, 'c')])
    expect(merged.map((m) => [m.id, m.seen])).toEqual([['1', false], ['2', true], ['3', false]])
  })
})

describe('announcements', () => {
  const notice = (id: string, style: string, title: string) =>
    ({ id, style, title, body: 'Details', image_url: null, link_url: null, link_label: '' })

  it('shows a banner and one popup at a time, and remembers closing', async () => {
    const posted: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') {
        posted.push(url)
        return new Response(null, { status: 204 })
      }
      return Response.json([notice('1', 'popup', 'New feature'), notice('2', 'banner', 'Holiday'), notice('3', 'popup', 'Second')])
    }))
    render(<Announcements busy={false} />)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Holiday' })).toBeTruthy()
    expect(screen.queryByText('Second')).toBeNull()
    click('Got it')
    expect(screen.getByText('Second')).toBeTruthy()
    click('Close Holiday')
    expect(screen.queryByRole('region', { name: 'Holiday' })).toBeNull()
    expect(posted).toEqual(['/api/announcements/1/close', '/api/announcements/2/close'])
  })

  it('holds the popup back while a table is open', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([notice('1', 'popup', 'New feature'), notice('2', 'banner', 'Holiday')])))
    render(<Announcements busy />)
    await screen.findByText('Holiday')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('publishes to chosen restaurants only', async () => {
    let sent: FormData | undefined
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === 'POST') sent = init.body as FormData
      return Response.json([])
    }))
    const shops = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }] as Shop[]
    render(<AdminNotices shops={shops} />)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Launch' } })
    fireEvent.click(screen.getByLabelText('Chosen restaurants'))
    click('Publish')
    expect(screen.getByRole('alert').textContent).toBe('Choose at least one restaurant')
    expect(sent).toBeUndefined()
    fireEvent.click(screen.getByLabelText('Beta'))
    click('Publish')
    await screen.findByText('Published')
    expect([sent!.get('title'), sent!.get('everyone'), sent!.get('restaurant_ids')]).toEqual(['Launch', 'false', 'b'])
  })
})

describe('plan warning', () => {
  it.each([[3, 'in 3 days'], [1, 'in 1 day'], [0, 'today']])('says when %i days are left', async (days, text) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ends_on: '2027-01-03', days_left: days })))
    const contact = vi.fn()
    render(<PlanWarning onContact={contact} />)
    expect((await screen.findByRole('alert')).textContent).toContain(`Your software plan ends ${text}`)
    click('Message support')
    expect(contact).toHaveBeenCalled()
  })

  it('stays away otherwise', async () => {
    const fetch = vi.fn(async () => Response.json({ ends_on: null, days_left: null }))
    vi.stubGlobal('fetch', fetch)
    render(<PlanWarning onContact={() => {}} />)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('help and menu photos', () => {
  it('lists videos and searches them', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
      { id: '1', title: 'How to add QR', description: '', url: 'https://youtu.be/a' },
      { id: '2', title: 'How to pay salary', description: '', url: 'https://youtu.be/b' },
    ])))
    render(<HelpSection />)
    expect((await screen.findByRole('link', { name: /add QR/ })).getAttribute('href')).toBe('https://youtu.be/a')
    fireEvent.change(screen.getByLabelText('Search help'), { target: { value: 'salary' } })
    expect(screen.queryByRole('link', { name: /add QR/ })).toBeNull()
  })

  it('plays a YouTube video on the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
      { id: '1', title: 'How to add QR', description: '', url: 'https://youtube.com/shorts/abcdefghij1?feature=share' },
    ])))
    render(<HelpSection />)
    fireEvent.click(await screen.findByRole('link', { name: /add QR/ }))
    expect(screen.getByTitle('How to add QR').getAttribute('src')).toContain('youtube-nocookie.com/embed/abcdefghij1?')
    click('Close')
    expect(screen.queryByTitle('How to add QR')).toBeNull()
  })

  it('uploads each photo, then sends them', async () => {
    const posted: string[] = []
    let photos: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === 'GET') return Response.json(null)
      posted.push(url)
      if (url.endsWith('/photos')) photos = [...photos, `/p${photos.length}.webp`]
      return Response.json({ id: 'r', status: url.endsWith('/send') ? 'sent' : 'draft', photos, note: '', sent_at: null })
    }))
    render(<MenuPhotos />)
    click('Send menu photos')
    const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('From gallery'), { target: { files: [file, file] } })
    await screen.findByAltText('Menu page 2')
    click('Send to us')
    await screen.findByText('We are adding your menu')
    expect(posted).toEqual(['/api/menu-request/photos', '/api/menu-request/photos', '/api/menu-request/send'])
  })

  it('lets Super Admin edit the menu of the restaurant that sent it', async () => {
    const seen: (string | undefined)[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url === '/api/menu') seen.push((init.headers as Record<string, string>)['X-Restaurant-Id'])
      return Response.json({ currency: 'INR', categories: [] })
    }))
    const request = { id: 'r', restaurant_id: 'shop9', restaurant_name: 'Alpha', status: 'sent' as const, photos: ['/p.webp'], note: 'Half too', sent_at: null }
    const done = vi.fn(async () => {})
    render(<AdminMenus requests={{ list: [request], error: '', waiting: 1, done }} shops={[]} />)
    click('Open menu request from Alpha')
    await screen.findByText(/Start with a category/)
    expect(seen).toEqual(['shop9'])
    expect(screen.getByAltText('Menu page 1')).toBeTruthy()
    click('Menu added, tell the restaurant')
    expect(done).toHaveBeenCalledWith('r')
  })
})

describe('home page', () => {
  it('offers the trial and sign in, counts the visit, and gives no way into the admin area', async () => {
    const events: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (url !== '/api/site/event') return new Response(null, { status: 401 })
      events.push(JSON.parse(init.body as string).kind)
      return new Response(null, { status: 204 })
    }))
    render(<AuthProvider><MemoryRouter><Home /></MemoryRouter></AuthProvider>)
    await vi.waitFor(() => expect(events).toEqual(['view']))
    expect(screen.getByLabelText('DineEasy video').getAttribute('preload')).toBe('none')
    expect(screen.getByText('First 45 days completely free')).toBeTruthy()
    expect(screen.getAllByText('₹949').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('link', { name: 'Chat on WhatsApp' }))
    expect(events).toEqual(['view', 'whatsapp'])
    expect(screen.getByRole('link', { name: 'Start free for 45 days' }).getAttribute('href')).toContain('https://wa.me/919304735742')
    expect(screen.getByRole('link', { name: /Email us to start/ }).getAttribute('href')).toContain('mailto:sonisahil9905@gmail.com')
    expect(screen.getByRole('link', { name: /Sign in/ }).getAttribute('href')).toBe('/login')
    expect(screen.getByRole('link', { name: 'Chat on WhatsApp' }).getAttribute('href')).toContain('https://wa.me/919304735742?text=')
    expect(screen.queryByRole('link', { name: /admin/i })).toBeNull()
  })
})
