import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { db } from '@/db'
import { withTotals } from './calc'

export const useAccounts = () => useLiveQuery(() => db.accounts.orderBy('order').toArray(), []) ?? []
export const useHeads = () => useLiveQuery(() => db.heads.orderBy('order').toArray(), []) ?? []
export const useSnapshots = () => useLiveQuery(() => db.snapshots.orderBy('date').toArray(), [])
export const useEarnings = () => useLiveQuery(() => db.earnings.orderBy('date').toArray(), [])
export const useInvestments = () => useLiveQuery(() => db.investments.orderBy('buyDate').reverse().toArray(), [])
export const useContacts = () => useLiveQuery(() => db.contacts.orderBy('name').toArray(), [])
export const useKhata = () => useLiveQuery(() => db.khata.toArray(), [])
export const useBills = () => useLiveQuery(() => db.bills.orderBy('number').reverse().toArray(), [])
/** '' when not set yet, undefined only while loading */
export function useSetting(key: string) {
  return useLiveQuery(() => db.settings.get(key).then((r) => r?.value ?? ''), [key])
}
export const saveSetting = (key: string, value: string) => db.settings.put({ key, value })
export const useAutopays = () => useLiveQuery(() => db.autopays.toArray(), [])

/** month-end snapshots with all derived totals, oldest → newest */
export function useSnapshotRows() {
  const accounts = useAccounts()
  const heads = useHeads()
  const snaps = useSnapshots()
  const rows = useMemo(() => (snaps ? withTotals(snaps, accounts, heads) : undefined), [snaps, accounts, heads])
  return { rows, accounts, heads }
}
