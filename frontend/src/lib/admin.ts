export type Shop = {
  id: string
  name: string
  slug: string
  state: 'active' | 'suspended' | 'expired'
  status: 'active' | 'suspended'
  plan_expires_on: string | null
  phone: string | null
  country: string
  currency: string
  timezone: string
  created_at: string
  owner_name: string
  owner_username: string
  owner_signed_in_once: boolean
}

export type Credentials = { username: string; temporary_password: string }

export const DAY = 86_400_000

/** Whole days from today until the plan ends; negative once it has ended. */
export function daysLeft(date: string, now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((Date.parse(date) - today) / DAY)
}

export const endingSoon = (shop: Shop) =>
  shop.state === 'active' && !!shop.plan_expires_on && daysLeft(shop.plan_expires_on) <= 7

export function loginMessage(shop: string, login: Credentials, address: string) {
  return `Your ${shop} account is ready.\nSign in: ${address}\nUsername: ${login.username}\nTemporary password: ${login.temporary_password}\nYou will be asked to choose your own password.`
}

export const whatsappLink = (phone: string | null, message: string) =>
  `https://wa.me/${phone?.replace('+', '') ?? ''}?text=${encodeURIComponent(message)}`

const codes =
  'AD AE AF AG AI AL AM AO AR AS AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WS XK YE YT ZA ZM ZW'.split(' ')

export function countries(): [string, string][] {
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  return codes.map((c): [string, string] => [c, names.of(c) ?? c]).sort((a, b) => a[1].localeCompare(b[1]))
}

/** The browser's list, plus `current` in case it is spelled differently there. */
export function choices(kind: 'currency' | 'timeZone', current: string): string[] {
  const all = Intl.supportedValuesOf(kind)
  return all.includes(current) ? all : [current, ...all]
}
