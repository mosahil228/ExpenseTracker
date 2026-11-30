import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Receipt, Plus, UserRound, ChevronRight, Sparkles, CheckCircle2, Copy, ImageUp, Trash2, QrCode } from 'lucide-react'
import { toast } from 'sonner'
import { nanoid } from 'nanoid'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Bill, type BillItem } from '@/db'
import { Card, Fab, Sheet, Field, Input, Button, DeleteButton, Money, Empty, SectionLabel, listItem, ease } from '@/components/ui'
import { useBills, useSetting, saveSetting } from '@/lib/hooks'
import { billTotal, billNo } from '@/lib/calc'
import { inr, fullDate, todayISO, num } from '@/lib/format'
import { tap, copyText } from '@/lib/native'
import { QrCrop, readImage } from '@/components/QrCrop'
import { cn } from '@/lib/utils'

/** People | Bills switch shown at the top of the Khata tab */
export function KhataSwitch({ value }: { value: 'people' | 'bills' }) {
  const nav = useNavigate()
  return (
    <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-white/[0.04] p-1">
      {([['people', 'People', '/khata'], ['bills', 'Bills', '/khata/bills']] as const).map(([k, label, to]) => (
        <button key={k} type="button" onClick={() => { if (k !== value) { tap(); nav(to) } }}
          className={cn('relative h-10 rounded-xl text-[14px] font-semibold', value === k ? 'text-zinc-950' : 'text-zinc-400')}>
          {value === k && <motion.span layoutId="khata-switch" className="absolute inset-0 rounded-xl bg-lime-300" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  )
}

async function createBill() {
  const last = await db.bills.orderBy('number').last()
  return (await db.bills.add({ number: (last?.number ?? 0) + 1, client: '', date: todayISO(), items: [], paid: false, createdAt: Date.now() })) as number
}

/* ======================= Bills list ======================= */

export default function Bills() {
  const nav = useNavigate()
  const bills = useBills()
  const myName = useSetting('myName')
  const upi = useSetting('upi')
  const qrImage = useSetting('qrImage')
  const [profile, setProfile] = useState(false)

  const list = (bills ?? []).filter((b) => b.client || b.items.length)
  const due = list.filter((b) => !b.paid).reduce((s, b) => s + billTotal(b), 0)
  const received = list.filter((b) => b.paid).reduce((s, b) => s + billTotal(b), 0)

  return (
    <>
      <header className="mb-4 pt-2">
        <p className="mb-1 text-[13px] font-medium text-zinc-500">{list.length} {list.length === 1 ? 'bill' : 'bills'}</p>
        <h1 className="text-[28px] font-bold leading-none tracking-tight">Khata</h1>
      </header>
      <KhataSwitch value="bills" />

      <div className="grid grid-cols-2 gap-3">
        <Card className="bg-amber-300/[0.06]">
          <div className="text-[12px] font-medium text-zinc-400">To receive</div>
          <Money value={due} className="mt-1 block text-[22px] font-extrabold tracking-tight text-amber-300" />
        </Card>
        <Card delay={0.05} className="bg-lime-300/[0.06]">
          <div className="text-[12px] font-medium text-zinc-400">Received</div>
          <Money value={received} className="mt-1 block text-[22px] font-extrabold tracking-tight text-lime-300" />
        </Card>
      </div>

      {/* your details for receipts */}
      {myName !== undefined && (
        <Card delay={0.1} onClick={() => setProfile(true)} className="mt-3 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-2xl bg-sky-300/10 text-sky-300"><UserRound className="size-5" /></div>
          <div className="min-w-0 flex-1">
            {myName ? (
              <>
                <div className="truncate text-[15px] font-semibold">{myName}</div>
                <div className="truncate text-[12px] text-zinc-500">{upi ? `UPI: ${upi}` : 'Add UPI ID & scanner for receipts'}{qrImage ? ' · Scanner added' : ''}</div>
              </>
            ) : (
              <>
                <div className="text-[15px] font-semibold text-sky-300">Add your name</div>
                <div className="text-[12px] text-zinc-500">Shown as "From" on every receipt</div>
              </>
            )}
          </div>
          {upi ? (
            <button aria-label="Copy UPI ID" onClick={async (e) => { e.stopPropagation(); tap(); if (await copyText(upi)) toast.success('UPI ID copied') }}
              className="grid size-9 place-items-center rounded-full bg-white/[0.06] text-zinc-300 active:bg-white/10"><Copy className="size-4" /></button>
          ) : <ChevronRight className="size-4 text-zinc-600" />}
        </Card>
      )}

      <SectionLabel>Bills</SectionLabel>
      {bills && list.length === 0 && (
        <Empty icon={<Receipt className="size-7" />} title="No bills yet" text="Did some work for someone? Add each job with its amount and send them a smart receipt."
          action={<Button onClick={async () => nav(`/khata/bills/${await createBill()}`)}>Create first bill</Button>} />
      )}
      <ul className="space-y-2.5">
        <AnimatePresence>
          {list.map((b, i) => (
            <motion.li key={b.id} layout {...listItem(i)}>
              <Card onClick={() => nav(`/khata/bills/${b.id}`)} className="flex items-center gap-3">
                <div className={cn('grid size-11 shrink-0 place-items-center rounded-2xl', b.paid ? 'bg-lime-300/10 text-lime-300' : 'bg-amber-300/10 text-amber-300')}>
                  {b.paid ? <CheckCircle2 className="size-5" /> : <Receipt className="size-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">{b.client || 'Unnamed'}</div>
                  <div className="truncate text-[12px] text-zinc-500">{billNo(b.number)} · {fullDate(b.date)}{b.title ? ` · ${b.title}` : ''}</div>
                </div>
                <div className="text-right">
                  <div className="text-[15px] font-bold tabular-nums">{inr(billTotal(b))}</div>
                  <span className={cn('text-[11px] font-semibold', b.paid ? 'text-lime-300' : 'text-amber-300')}>{b.paid ? 'Paid' : 'Due'}</span>
                </div>
              </Card>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <Fab onClick={async () => nav(`/khata/bills/${await createBill()}`)} label="New bill" />
      {profile && <ProfileSheet name={myName ?? ''} upi={upi ?? ''} qr={qrImage ?? ''} onClose={() => setProfile(false)} />}
    </>
  )
}

function ProfileSheet({ name: n0, upi: u0, qr: q0, onClose }: { name: string; upi: string; qr: string; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const [name, setName] = useState(n0)
  const [upi, setUpi] = useState(u0)
  const [qr, setQr] = useState(q0)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const close = () => { setOpen(false); setTimeout(onClose, 250) }
  return (
    <>
      <Sheet open={open && !cropSrc} onClose={close} title="Your details" footer={<Button className="flex-1" onClick={async () => {
        await saveSetting('myName', name.trim()); await saveSetting('upi', upi.trim()); await saveSetting('qrImage', qr); tap('success'); toast.success('Saved'); close()
      }}>Save</Button>}>
        <Field label="Your name / business name"><Input value={name} placeholder="e.g. Sahil" onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="UPI ID">
          <div className="flex gap-2">
            <Input value={upi} placeholder="yourname@okaxis" autoCapitalize="none" onChange={(e) => setUpi(e.target.value)} />
            <button type="button" aria-label="Copy UPI ID" disabled={!upi.trim()} onClick={async () => { tap(); if (await copyText(upi.trim())) toast.success('UPI ID copied') }}
              className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/[0.06] text-zinc-300 disabled:opacity-30"><Copy className="size-4" /></button>
          </div>
        </Field>

        <p className="mb-1.5 mt-1 px-1 text-[13px] font-medium text-zinc-400">Payment scanner (QR)</p>
        <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3">
          <div className="grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06]">
            {qr ? <img src={qr} alt="Your scanner" className="size-full object-cover" /> : <QrCode className="size-8 text-zinc-600" />}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <button type="button" onClick={() => { tap(); fileRef.current?.click() }}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-lime-300 text-[14px] font-semibold text-zinc-950"><ImageUp className="size-4" /> {qr ? 'Change' : 'Upload from gallery'}</button>
            {qr && (
              <div className="flex gap-2">
                <button type="button" onClick={() => { tap(); setCropSrc(qr) }} className="h-9 flex-1 rounded-xl bg-white/[0.06] text-[13px] font-semibold">Re-crop</button>
                <button type="button" onClick={() => { tap(); setQr('') }} aria-label="Remove scanner" className="grid size-9 place-items-center rounded-xl bg-rose-500/10 text-rose-400"><Trash2 className="size-4" /></button>
              </div>
            )}
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (!f) return
          try { setCropSrc(await readImage(f)) } catch { toast.error('Could not open that image') }
        }} />
        <p className="mt-3 px-1 text-[12px] leading-relaxed text-zinc-500">
          Your scanner shows on unpaid receipts. No scanner? With just a UPI ID, receipts make a QR with the amount already filled in.
        </p>
      </Sheet>
      {cropSrc && <QrCrop src={cropSrc} onCancel={() => setCropSrc(null)} onDone={(url) => { setQr(url); setCropSrc(null); tap('success') }} />}
    </>
  )
}

/** Your name, UPI ID and scanner, editable right inside a bill. Saves instantly; used on every receipt. */
function PaymentDetails() {
  const myName = useSetting('myName')
  const upi = useSetting('upi')
  const qr = useSetting('qrImage')
  const [name, setName] = useState<string | null>(null)
  const [upiText, setUpiText] = useState<string | null>(null)
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  if (myName === undefined || upi === undefined || qr === undefined) return null
  const nameVal = name ?? myName
  const upiVal = upiText ?? upi

  return (
    <>
      <SectionLabel right={<span className="text-[11px] text-zinc-600">Used on all bills</span>}>Your payment details</SectionLabel>
      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="mb-1 px-1 text-[12px] font-medium text-zinc-500">Your name</div>
            <Input value={nameVal} placeholder="e.g. Sahil" onChange={(e) => setName(e.target.value)} onBlur={() => saveSetting('myName', nameVal.trim())} className="h-11 text-[15px]" />
          </div>
          <div>
            <div className="mb-1 px-1 text-[12px] font-medium text-zinc-500">UPI ID</div>
            <div className="relative">
              <Input value={upiVal} placeholder="name@okaxis" autoCapitalize="none" onChange={(e) => setUpiText(e.target.value)} onBlur={() => saveSetting('upi', upiVal.trim())} className="h-11 pr-10 text-[15px]" />
              <button type="button" aria-label="Copy UPI ID" disabled={!upiVal.trim()} onClick={async () => { tap(); if (await copyText(upiVal.trim())) toast.success('UPI ID copied') }}
                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-zinc-400 active:bg-white/10 disabled:opacity-30"><Copy className="size-4" /></button>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { tap(); qr ? setCropSrc(qr) : fileRef.current?.click() }}
            className="grid size-[76px] shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06]">
            {qr ? <img src={qr} alt="Your scanner" className="size-full object-cover" /> : <QrCode className="size-7 text-zinc-600" />}
          </button>
          <div className="min-w-0 flex-1 space-y-2">
            <button type="button" onClick={() => { tap(); fileRef.current?.click() }}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-lime-300 text-[14px] font-semibold text-zinc-950"><ImageUp className="size-4" /> {qr ? 'Change QR scanner' : 'Upload QR scanner'}</button>
            {qr ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => { tap(); setCropSrc(qr) }} className="h-9 flex-1 rounded-xl bg-white/[0.06] text-[13px] font-semibold">Crop</button>
                <button type="button" onClick={() => { tap(); saveSetting('qrImage', ''); toast('Scanner removed') }} aria-label="Remove scanner" className="grid size-9 place-items-center rounded-xl bg-rose-500/10 text-rose-400"><Trash2 className="size-4" /></button>
              </div>
            ) : <p className="px-1 text-[11.5px] leading-snug text-zinc-500">From your gallery. You can crop it after picking.</p>}
          </div>
        </div>
      </Card>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''
        if (!f) return
        try { setCropSrc(await readImage(f)) } catch { toast.error('Could not open that image') }
      }} />
      {cropSrc && <QrCrop src={cropSrc} onCancel={() => setCropSrc(null)} onDone={async (url) => { await saveSetting('qrImage', url); setCropSrc(null); tap('success'); toast.success('Scanner saved') }} />}
    </>
  )
}

/* ======================= Bill editor ======================= */

export function BillEditor() {
  const { id } = useParams()
  const nav = useNavigate()
  const billId = Number(id)
  const stored = useLiveQuery(() => db.bills.get(billId), [billId])
  const [bill, setBill] = useState<Bill | null>(null)
  const [desc, setDesc] = useState('')
  const [amount, setAmount] = useState('')
  const [editingItem, setEditingItem] = useState<BillItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const descRef = useRef<HTMLInputElement>(null)
  const latest = useRef<Bill | null>(null)
  const deleted = useRef(false)

  // load once
  useEffect(() => { if (stored && !bill) setBill(stored) }, [stored, bill])
  latest.current = bill

  // autosave (debounced)
  useEffect(() => {
    if (!bill) return
    const t = setTimeout(() => db.bills.put(bill), 300)
    return () => clearTimeout(t)
  }, [bill])

  // leaving an empty bill → remove it; otherwise flush last change
  useEffect(() => () => {
    const b = latest.current
    if (!b?.id || deleted.current) return
    if (!b.client.trim() && b.items.length === 0) db.bills.delete(b.id)
    else db.bills.put(b)
  }, [])

  if (stored === undefined) return null
  if (stored === null && !bill) return <Empty icon={<Receipt className="size-7" />} title="Bill not found" text="It may have been deleted." action={<Button onClick={() => nav('/khata/bills')}>Back to bills</Button>} />
  if (!bill) return null

  const set = (patch: Partial<Bill>) => setBill((b) => (b ? { ...b, ...patch } : b))
  const total = billTotal(bill)

  function addItem() {
    if (!desc.trim() && !num(amount)) { descRef.current?.focus(); return }
    if (!num(amount)) { toast.error('Enter the amount'); return }
    tap()
    set({ items: [...bill!.items, { id: nanoid(8), desc: desc.trim() || 'Work', amount: num(amount) }] })
    setDesc(''); setAmount('')
    descRef.current?.focus()
  }

  function finalReceipt() {
    if (!bill!.client.trim()) { toast.error('Add who this bill is for'); return }
    if (bill!.items.length === 0) { toast.error('Add at least one item'); return }
    db.bills.put(bill!).then(() => { tap('medium'); nav(`/khata/bills/${bill!.id}/receipt`) })
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <button onClick={() => { tap(); nav('/khata/bills') }} className="-ml-1 flex h-9 items-center gap-1 rounded-full pr-3 text-[14px] text-zinc-400 active:text-zinc-100">
          <ArrowLeft className="size-4" /> Bills
        </button>
        <span className="rounded-full bg-white/[0.05] px-3 py-1 font-mono text-[12px] text-zinc-400">{billNo(bill.number)}</span>
      </div>

      <h1 className="mt-2 text-[26px] font-bold tracking-tight">{bill.client.trim() || 'New bill'}</h1>

      <div className="mt-4">
        <Field label="Bill to (name)"><Input value={bill.client} autoFocus={!bill.client} placeholder="Who has to pay?" onChange={(e) => set({ client: e.target.value })} /></Field>
        <div className="grid grid-cols-[1fr_140px] gap-3">
          <Field label="Work / project (optional)"><Input value={bill.title ?? ''} placeholder="e.g. Website design" onChange={(e) => set({ title: e.target.value || undefined })} /></Field>
          <Field label="Date"><Input type="date" value={bill.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        </div>
      </div>

      <SectionLabel right={<span className="text-[12px] text-zinc-500">{bill.items.length} items</span>}>Items</SectionLabel>
      <Card className="p-2">
        <AnimatePresence initial={false}>
          {bill.items.map((it, i) => (
            <motion.button
              key={it.id} layout
              initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0, x: -30 }}
              transition={{ duration: 0.25, ease }}
              onClick={() => { tap(); setEditingItem(it) }}
              className="flex w-full items-center gap-3 overflow-hidden rounded-xl px-2 py-2.5 text-left active:bg-white/[0.04]"
            >
              <span className="w-6 font-mono text-[12px] text-zinc-600">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate text-[15px]">{it.desc}</span>
              <span className="font-semibold tabular-nums">{inr(it.amount)}</span>
            </motion.button>
          ))}
        </AnimatePresence>

        {/* quick add row */}
        <div className="mt-1 flex items-center gap-2 border-t border-white/[0.06] pt-2">
          <input ref={descRef} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Work details"
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            className="h-11 min-w-0 flex-1 rounded-xl bg-white/[0.04] px-3 text-[15px] outline-none placeholder:text-zinc-600 focus:bg-white/[0.07]" />
          <div className="relative w-[108px]">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-zinc-500">₹</span>
            <input value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0"
              onKeyDown={(e) => e.key === 'Enter' && addItem()}
              className="h-11 w-full rounded-xl bg-white/[0.04] pl-7 pr-2 text-[15px] tabular-nums outline-none placeholder:text-zinc-600 focus:bg-white/[0.07]" />
          </div>
          <motion.button whileTap={{ scale: 0.88 }} onClick={addItem} aria-label="Add item" className="grid size-11 shrink-0 place-items-center rounded-xl bg-lime-300 text-zinc-950">
            <Plus className="size-5" strokeWidth={2.6} />
          </motion.button>
        </div>
      </Card>

      <Card delay={0.05} className="mt-3 flex items-end justify-between">
        <div>
          <div className="text-[12px] font-medium text-zinc-500">Total</div>
          <Money value={total} className="block text-[32px] font-extrabold leading-tight tracking-tight text-lime-300" />
        </div>
        <span className={cn('mb-1 rounded-full px-2.5 py-1 text-[12px] font-semibold', bill.paid ? 'bg-lime-300/10 text-lime-300' : 'bg-amber-300/10 text-amber-300')}>{bill.paid ? 'Paid' : 'Payment due'}</span>
      </Card>

      <PaymentDetails />

      <div className="mt-3">
        <Field label="Note on receipt (optional)"><Input value={bill.note ?? ''} placeholder="e.g. Please pay within 7 days" onChange={(e) => set({ note: e.target.value || undefined })} /></Field>
      </div>

      <div className="mt-2 flex gap-2 pb-24">
        <Button variant="soft" className="flex-1" onClick={() => set({ paid: !bill.paid, paidDate: !bill.paid ? todayISO() : undefined })}>
          {bill.paid ? 'Mark as unpaid' : 'Mark as paid'}
        </Button>
        <Button variant="danger" onClick={() => setDeleting(true)}>Delete</Button>
      </div>

      {createPortal(
        <div className="fixed inset-x-0 z-30 mx-auto max-w-md px-4" style={{ bottom: 'calc(var(--sab) + 92px)' }}>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={finalReceipt}
            className="relative flex h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-lime-300 text-[16px] font-bold text-zinc-950 shadow-[0_12px_40px_-8px_rgba(190,242,100,0.6)]"
          >
            <motion.span className="absolute inset-y-0 w-24 -skew-x-12 bg-white/40 blur-md" animate={{ x: ['-150%', '450%'] }} transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 1.2, ease: 'easeInOut' }} />
            <Sparkles className="relative size-5" />
            <span className="relative">Final Receipt · {inr(total)}</span>
          </motion.button>
        </div>,
        document.body,
      )}

      {editingItem && <ItemSheet item={editingItem} onClose={() => setEditingItem(null)}
        onSave={(it) => set({ items: bill.items.map((x) => (x.id === it.id ? it : x)) })}
        onDelete={() => set({ items: bill.items.filter((x) => x.id !== editingItem.id) })} />}

      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Delete this bill?" footer={<>
        <Button variant="soft" className="flex-1" onClick={() => setDeleting(false)}>Cancel</Button>
        <DeleteButton onConfirm={async () => { deleted.current = true; await db.bills.delete(billId); setDeleting(false); toast('Bill deleted'); nav('/khata/bills') }} />
      </>}>
        <p className="text-[14px] text-zinc-400">{billNo(bill.number)} for {bill.client || 'this person'} ({inr(total)}) will be deleted.</p>
      </Sheet>
    </>
  )
}

function ItemSheet({ item, onClose, onSave, onDelete }: { item: BillItem; onClose: () => void; onSave: (i: BillItem) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(true)
  const [desc, setDesc] = useState(item.desc)
  const [amount, setAmount] = useState(String(item.amount))
  const close = () => { setOpen(false); setTimeout(onClose, 250) }
  return (
    <Sheet open={open} onClose={close} title="Edit item" footer={<>
      <DeleteButton onConfirm={() => { onDelete(); close() }} />
      <Button className="flex-1" onClick={() => { if (!num(amount)) { toast.error('Enter the amount'); return } onSave({ ...item, desc: desc.trim() || 'Work', amount: num(amount) }); tap('success'); close() }}>Save</Button>
    </>}>
      <Field label="Work details"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <Field label="Amount"><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
    </Sheet>
  )
}
