export type Staff = {
  id: string
  username: string
  name: string
  job: string
  permissions: string[]
  is_active: boolean
  signed_in_once: boolean
}

export const permissionList: [id: string, label: string, hint?: string][] = [
  ['view_orders', 'See table orders'],
  ['edit_orders', 'Change quantities on an order'],
  ['make_bills', 'Make bills and reset tables', 'Also lets them change prices and add GST'],
  ['give_discounts', 'Give discounts'],
  ['edit_menu', 'Edit the menu'],
  ['manage_tables', 'Manage tables and QR codes'],
  ['view_feedback', 'Read feedback'],
  ['view_customers', 'See customer numbers'],
  ['view_salary', 'Manage attendance and salaries', 'They can change anyone’s pay, including their own'],
  ['view_reports', 'See sales reports'],
]

/** Starting points; the owner can change any tick afterwards. */
export const jobs: Record<string, string[]> = {
  Waiter: ['view_orders'],
  Chef: ['view_orders'],
  Cashier: ['view_orders', 'make_bills'],
  Manager: ['view_orders', 'edit_orders', 'make_bills', 'give_discounts', 'edit_menu', 'manage_tables', 'view_feedback', 'view_customers'],
}

const needs: Record<string, string[]> = {
  edit_orders: ['view_orders'],
  make_bills: ['view_orders'],
  give_discounts: ['make_bills', 'view_orders'],
}

/** Tick or untick one, keeping the set sensible (the server does the same). */
export function toggle(current: string[], id: string): string[] {
  if (!current.includes(id)) return [...new Set([...current, id, ...(needs[id] ?? [])])]
  return current.filter((p) => p !== id && !needs[p]?.includes(id))
}
