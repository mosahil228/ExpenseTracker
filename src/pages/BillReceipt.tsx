import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import NumberFlow from '@number-flow/react'
import QRCode from 'qrcode'
import { toPng } from 'html-to-image'
import { X, Pencil, CheckCircle2, RotateCcw, Copy, Download, Loader2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import '@fontsource-variable/jetbrains-mono'
import { db } from '@/db'
import { useSetting } from '@/lib/hooks'
import { billTotal, billNo, rupeesInWords } from '@/lib/calc'
import { fullDate, inr, todayISO, INR_FORMAT } from '@/lib/format'
import { tap, copyText, saveFile } from '@/lib/native'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const MONO = { fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace" }
const ease = [0.22, 1, 0.36, 1] as const

function hashHex(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x1234567
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822507) }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).toUpperCase()
}

/** decorative barcode, unique per bill */
function Barcode({ seed }: { seed: string }) {
  const bars = useMemo(() => {
    const out: { x: number; w: number }[] = []
    let x = 0, k = 0
    while (x < 236) {
      const c = seed.charCodeAt(k % seed.length) + k * 7
      const w = 1 + (c % 3)
      out.push({ x, w })
      x += w + 1 + ((c >> 2) % 3)
      k++
    }
    return out
  }, [seed])
  return (
    <svg viewBox="0 0 240 36" className="h-9 w-full" preserveAspectRatio="none">
      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={36} fill="currentColor" />)}
    </svg>
  )
}

export default function BillReceipt() {
  const { id } = useParams()
  const nav = useNavigate()
  const billId = Number(id)
  const bill = useLiveQuery(() => db.bills.get(billId), [billId])
  const myName = useSetting('myName')
  const upi = useSetting('upi')
  const qrImage = useSetting('qrImage')
  const [controls, setControls] = useState(true)
  const [shown, setShown] = useState(0) // animate total from 0
  const [qr, setQr] = useState<string | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  const [capturing, setCapturing] = useState(false)

  const total = bill ? billTotal(bill) : 0
  const no = bill ? billNo(bill.number) : ''
  const txn = bill ? hashHex(`${bill.number}-${bill.createdAt}-${total}-${bill.client}`) : ''

  useEffect(() => { const t = setTimeout(() => setShown(total), 650); return () => clearTimeout(t) }, [total])
  useEffect(() => {
    if (!bill || bill.paid) { setQr(null); return }
    if (qrImage) { setQr(qrImage); return } // your own uploaded scanner wins
    if (!upi) { setQr(null); return }
    const url = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(myName || 'Payee')}&am=${total.toFixed(2)}&cu=INR&tn=${encodeURIComponent(no)}`
    QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M', color: { dark: '#0b0b0f', light: '#ffffff' } }).then(setQr).catch(() => setQr(null))
  }, [bill, upi, qrImage, myName, total, no])

  // scale the whole receipt so it always fits on one screen (for one clean screenshot)
  useLayoutEffect(() => {
    const stage = stageRef.current, card = cardRef.current
    if (!stage || !card) return
    const measure = () => {
      const cs = getComputedStyle(stage)
      const availH = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      const availW = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const h = card.offsetHeight, w = card.offsetWidth
      if (!h || !w) return
      setFit(Math.min(1, availH / h, availW / w))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(stage); ro.observe(card)
    return () => ro.disconnect()
  }, [bill, controls, qr])

  if (bill === undefined) return null
  if (bill === null) { nav('/khata/bills', { replace: true }); return null }

  const n = bill.items.length
  const twoCol = n > 6 // long bills: items in two columns (left / right) so the receipt stays short
  const density = twoCol ? (n > 24 ? 2 : 1) : 0
  const rows = Math.ceil(n / 2)
  const columns = twoCol ? [bill.items.slice(0, rows), bill.items.slice(rows)] : [bill.items]

  async function downloadImage() {
    if (!cardRef.current || capturing) return
    tap('medium')
    setCapturing(true)
    try {
      await new Promise((r) => setTimeout(r, 120)) // let the plain total render
      const node = cardRef.current
      const card = await toPng(node, { pixelRatio: 3, cacheBust: true, style: { transform: 'none', filter: 'none', margin: '0' } })
      // put the card on a dark canvas with some breathing room + glow
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = card })
      const pad = Math.round(img.width * 0.07)
      const c = document.createElement('canvas')
      c.width = img.width + pad * 2; c.height = img.height + pad * 2
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#050507'; ctx.fillRect(0, 0, c.width, c.height)
      const g1 = ctx.createRadialGradient(0, 0, 0, 0, 0, c.width * 0.9); g1.addColorStop(0, 'rgba(190,242,100,0.22)'); g1.addColorStop(1, 'rgba(190,242,100,0)')
      ctx.fillStyle = g1; ctx.fillRect(0, 0, c.width, c.height)
      const g2 = ctx.createRadialGradient(c.width, c.height, 0, c.width, c.height, c.width * 0.9); g2.addColorStop(0, 'rgba(34,211,238,0.16)'); g2.addColorStop(1, 'rgba(34,211,238,0)')
      ctx.fillStyle = g2; ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, pad, pad)
      const b64 = c.toDataURL('image/png').split(',')[1]
      const r = await saveFile(`Receipt-${no}-${bill!.client.replace(/[^a-z0-9]+/gi, '_')}.png`, b64, 'image/png')
      tap('success')
      toast.success('Receipt image saved', { description: r.savedTo ?? 'Ready to share' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the image')
    }
    setCapturing(false)
  }
  const togglePaid = () => { tap('success'); db.bills.update(billId, { paid: !bill.paid, paidDate: bill.paid ? undefined : todayISO() }) }

  return createPortal(
    <div className="fixed inset-0 z-[60] overflow-hidden bg-[#050507] text-zinc-100">
      {/* ---------- techy background ---------- */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div className="absolute -left-32 -top-24 size-[420px] rounded-full bg-lime-400/20 blur-[110px]" animate={{ x: [0, 40, 0], y: [0, 30, 0] }} transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }} />
        <motion.div className="absolute -bottom-32 -right-24 size-[420px] rounded-full bg-cyan-400/15 blur-[110px]" animate={{ x: [0, -40, 0], y: [0, -30, 0] }} transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }} />
        <div className="absolute inset-x-[-50%] bottom-[-10%] h-[55%] opacity-40 [transform:perspective(500px)_rotateX(62deg)]"
          style={{ backgroundImage: 'linear-gradient(rgba(190,242,100,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(190,242,100,.18) 1px, transparent 1px)', backgroundSize: '44px 44px', maskImage: 'linear-gradient(to top, black, transparent)' }} />
        <div className="absolute inset-0 opacity-[0.035]" style={{ backgroundImage: 'repeating-linear-gradient(0deg, #fff 0 1px, transparent 1px 3px)' }} />
      </div>

      {/* ---------- controls (tap receipt to hide) ---------- */}
      <AnimatePresence>
        {controls && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            className="fixed inset-x-0 top-0 z-10 mx-auto flex max-w-md items-center justify-between px-4" style={{ paddingTop: 'calc(var(--sat) + 12px)' }}>
            <button onClick={() => { tap(); nav(`/khata/bills/${billId}`) }} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-white/10 backdrop-blur"><X className="size-5" /></button>
            <button onClick={() => { tap(); nav(`/khata/bills/${billId}`) }} className="flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-4 text-[14px] font-semibold backdrop-blur"><Pencil className="size-4" /> Edit</button>
          </motion.div>
        )}
      </AnimatePresence>

      <div ref={stageRef} className="fixed inset-0 flex items-center justify-center px-3 transition-[padding] duration-300"
        style={{ paddingTop: controls ? 'calc(var(--sat) + 66px)' : 'calc(var(--sat) + 14px)', paddingBottom: controls ? 'calc(var(--sab) + 104px)' : 'calc(var(--sab) + 14px)' }}>
        <motion.div animate={{ scale: fit }} transition={{ type: 'spring', stiffness: 260, damping: 30 }} className="w-full max-w-[380px] shrink-0">
        {/* ---------- the receipt ---------- */}
        <motion.div
          ref={cardRef}
          onClick={() => { tap(); setControls((c) => !c) }}
          initial={{ opacity: 0, y: 60, rotateX: 18, scale: 0.94, filter: 'blur(10px)' }}
          animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1, filter: 'blur(0px)' }}
          transition={{ duration: 0.8, ease }}
          className="relative w-full max-w-[380px] rounded-[30px] p-[1.5px] [transform-style:preserve-3d]"
          style={{ background: 'linear-gradient(150deg, #bef264 0%, #22d3ee 38%, rgba(255,255,255,.07) 62%, rgba(190,242,100,.5) 100%)', boxShadow: '0 30px 90px -20px rgba(190,242,100,.35), 0 0 0 1px rgba(255,255,255,.02)' }}
        >
          <div className="relative overflow-hidden rounded-[28.5px] bg-[#0b0b0f]">
            {/* one-time scan line */}
            <motion.div className="pointer-events-none absolute inset-x-0 z-20 h-28 bg-gradient-to-b from-transparent via-lime-300/15 to-transparent"
              initial={{ top: '-20%' }} animate={{ top: '110%' }} transition={{ duration: 1.6, delay: 0.5, ease: 'easeInOut' }} />
            {/* corner glow */}
            <div className="pointer-events-none absolute -right-20 -top-20 size-56 rounded-full bg-lime-300/10 blur-3xl" />

            {/* header */}
            <div className="relative px-6 pt-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-4 items-end gap-[3px]">
                    {[6, 10, 16].map((h, i) => <motion.span key={i} className="w-[4px] rounded-sm bg-lime-300" style={{ opacity: [0.4, 0.7, 1][i] }} initial={{ height: 0 }} animate={{ height: h }} transition={{ delay: 0.4 + i * 0.1, type: 'spring', stiffness: 300, damping: 15 }} />)}
                  </div>
                  <span className="text-[10.5px] font-semibold tracking-[0.16em] text-zinc-400" style={MONO}>MONEY TRACKER <span className="tracking-normal text-zinc-500">by</span> <span className="tracking-[0.08em] text-lime-300">SAHIL</span></span>
                </div>
                <span className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-[0.12em]', bill.paid ? 'bg-lime-300/12 text-lime-300' : 'bg-amber-300/10 text-amber-300')} style={MONO}>
                  <motion.span className={cn('size-1.5 rounded-full', bill.paid ? 'bg-lime-300' : 'bg-amber-300')} animate={bill.paid ? {} : { opacity: [1, 0.25, 1] }} transition={{ duration: 1.4, repeat: Infinity }} />
                  {bill.paid ? 'PAID' : 'PAYMENT DUE'}
                </span>
              </div>

              <div className="mt-6 flex items-end justify-between gap-3">
                <h1 className="text-[34px] font-extrabold leading-none tracking-[-0.03em]">Receipt</h1>
                <span className="pb-1 text-[13px] font-semibold text-lime-300" style={MONO}>#{no}</span>
              </div>
              {bill.title && <p className="mt-1.5 truncate text-[13px] text-zinc-500" style={MONO}>// {bill.title}</p>}

              {/* meta */}
              <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
                {([
                  ['FROM', myName || ''],
                  ['BILLED TO', bill.client],
                  ['ISSUED', fullDate(bill.date)],
                  [bill.paid ? 'PAID ON' : 'ITEMS', bill.paid ? (bill.paidDate ? fullDate(bill.paidDate) : '—') : String(bill.items.length).padStart(2, '0')],
                ] as const).filter(([k, v]) => k !== 'FROM' || v).map(([k, v], i) => (
                  <motion.div key={k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 + i * 0.06 }}>
                    <div className="text-[9.5px] font-semibold tracking-[0.18em] text-zinc-500" style={MONO}>{k}</div>
                    <div className={cn('mt-0.5 break-words text-[15px] font-bold leading-snug', k === 'BILLED TO' && 'text-lime-300')}>{v}</div>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* ticket notch divider */}
            <div className="relative my-5 flex items-center">
              <span className="absolute -left-3 size-6 rounded-full bg-[#050507]" />
              <span className="mx-5 h-px flex-1 border-t-2 border-dashed border-white/10" />
              <span className="absolute -right-3 size-6 rounded-full bg-[#050507]" />
            </div>

            {/* items */}
            <div className={cn(twoCol ? 'px-5' : 'px-6')}>
              <div className={cn('grid gap-x-5', twoCol && 'grid-cols-2')}>
                {columns.map((col, ci) => (
                  <div key={ci} className={cn(ci === 1 && 'border-l border-dashed border-white/10 pl-5')}>
                    <div className="mb-2 flex justify-between text-[9.5px] font-semibold tracking-[0.18em] text-zinc-500" style={MONO}><span>{twoCol ? 'ITEM' : 'DESCRIPTION'}</span><span>AMOUNT</span></div>
                    <div className={cn(density === 2 ? 'space-y-1' : density === 1 ? 'space-y-1.5' : 'space-y-2.5')}>
                      {col.map((it, j) => {
                        const i = ci * rows + j
                        return (
                          <motion.div key={it.id} className="flex items-baseline gap-1.5"
                            initial={{ opacity: 0, x: -14, filter: 'blur(4px)' }} animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }} transition={{ delay: 0.55 + Math.min(i, 20) * (density ? 0.035 : 0.07), duration: 0.4, ease }}>
                            <span className={cn('text-zinc-600', twoCol ? 'text-[9.5px]' : 'text-[11px]')} style={MONO}>{String(i + 1).padStart(2, '0')}</span>
                            <span lang="en" className={cn('min-w-0 leading-snug text-zinc-200', twoCol ? 'line-clamp-2 flex-1 text-[12px] [hyphens:auto]' : 'text-[14.5px]', density === 2 && 'text-[11.5px]')}>{it.desc}</span>
                            {!twoCol && <span className="mb-1 min-w-2 flex-1 border-b border-dotted border-white/15" />}
                            <span className={cn('shrink-0 font-semibold tabular-nums', twoCol ? 'text-[11.5px]' : 'text-[14px]', density === 2 && 'text-[10.5px]')} style={MONO}>{inr(it.amount)}</span>
                          </motion.div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* total */}
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.6 + bill.items.length * 0.07, duration: 0.5, ease }}
              className="relative mx-4 mt-5 overflow-hidden rounded-[22px] border border-lime-300/20 bg-lime-300/[0.06] px-5 py-4">
              <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'radial-gradient(#bef264 1px, transparent 1px)', backgroundSize: '10px 10px' }} />
              <div className="relative flex items-center justify-between text-[10px] font-semibold tracking-[0.2em] text-lime-300/70" style={MONO}>
                <span>{bill.paid ? 'TOTAL PAID' : 'TOTAL PAYABLE'}</span><span>INR</span>
              </div>
              {capturing ? (
                <span className="relative mt-1 block text-[42px] font-extrabold leading-none tracking-[-0.03em] text-lime-300 tabular-nums [text-shadow:0_0_30px_rgba(190,242,100,.45)]">{inr(total)}</span>
              ) : (
                <NumberFlow value={shown} locales="en-IN" format={INR_FORMAT}
                  className="relative mt-1 block text-[42px] font-extrabold leading-none tracking-[-0.03em] text-lime-300 [text-shadow:0_0_30px_rgba(190,242,100,.45)]" />
              )}
              <p className={cn('relative mt-2 text-[11.5px] leading-snug text-zinc-400', bill.paid && 'pr-24')}>{rupeesInWords(total)}</p>
              {/* PAID stamp */}
            <AnimatePresence>
              {bill.paid && (
                <motion.div key="stamp" initial={{ opacity: 0, scale: 2.4, rotate: -30 }} animate={{ opacity: 1, scale: 1, rotate: -14 }} exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.3 }}
                  className="pointer-events-none absolute right-4 top-1/2 z-10 -mt-7 rounded-2xl border-[3px] border-lime-300 px-4 py-1.5 text-center text-lime-300 [box-shadow:0_0_24px_rgba(190,242,100,.35),inset_0_0_18px_rgba(190,242,100,.2)]"
                  style={MONO}>
                  <div className="text-[26px] font-extrabold leading-none tracking-[0.15em]">PAID</div>
                  {bill.paidDate && <div className="mt-0.5 text-[9px] font-semibold tracking-[0.15em]">{fullDate(bill.paidDate).toUpperCase()}</div>}
                </motion.div>
              )}
            </AnimatePresence>
            </motion.div>

            {/* scan to pay */}
            {qr && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 + bill.items.length * 0.07 }}
                className="mx-4 mt-3 flex items-center gap-4 rounded-[22px] border border-white/[0.07] bg-white/[0.03] p-3">
                <div className="relative shrink-0 rounded-2xl bg-white p-1.5">
                  <img src={qr} alt="UPI QR" className="size-[92px] [image-rendering:pixelated]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-bold">Scan &amp; pay</div>
                  <div className="text-[12px] text-zinc-500">{qrImage ? `Any UPI app · pay ${inr(total)}` : 'Any UPI app · amount pre-filled'}</div>
                  {upi && (
                    <button onClick={async (e) => { e.stopPropagation(); tap(); if (await copyText(upi)) toast.success('UPI ID copied') }}
                      className="mt-1.5 flex max-w-full items-center gap-1.5 rounded-lg bg-white/[0.05] px-2 py-1 text-left active:bg-white/10">
                      <span className="truncate text-[11.5px] text-lime-300" style={MONO}>{upi}</span>
                      {!capturing && <Copy className="size-3 shrink-0 text-zinc-400" />}
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {bill.note && (
              <div className="mx-6 mt-4">
                <div className="text-[9.5px] font-semibold tracking-[0.18em] text-zinc-500" style={MONO}>NOTE</div>
                <p className="mt-1 text-[13px] leading-relaxed text-zinc-300">{bill.note}</p>
              </div>
            )}

            {/* footer */}
            <div className="mt-5 px-6 pb-6">
              <div className="text-zinc-300/70"><Barcode seed={txn} /></div>
              <div className="mt-2 flex justify-between text-[9.5px] tracking-[0.12em] text-zinc-600" style={MONO}>
                <span>TXN {txn.slice(0, 4)}-{txn.slice(4, 8)}-{txn.slice(8, 12)}</span>
                <span>{no}</span>
              </div>
              <p className="mt-3 text-center text-[11px] text-zinc-500">Generated with <b className="text-zinc-300">Money Tracker</b> · Powered by <b className="text-lime-300">Sahil</b></p>
            </div>

          </div>
        </motion.div>
        </motion.div>
      </div>

      {/* bottom controls */}
      <AnimatePresence>
        {controls && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
            className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md px-4" style={{ paddingBottom: 'calc(var(--sab) + 16px)' }}>
            <div className="flex gap-2">
              <motion.button whileTap={{ scale: 0.96 }} onClick={downloadImage} disabled={capturing}
                className="flex h-13 flex-[1.2] items-center justify-center gap-2 rounded-2xl bg-lime-300 text-[15px] font-bold text-zinc-950 disabled:opacity-60">
                {capturing ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />} {capturing ? 'Saving…' : 'Download'}
              </motion.button>
              <motion.button whileTap={{ scale: 0.96 }} onClick={togglePaid}
                className="flex h-13 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/10 text-[14px] font-bold text-zinc-100 backdrop-blur">
                {bill.paid ? <><RotateCcw className="size-4" /> Unpaid</> : <><CheckCircle2 className="size-4" /> Mark paid</>}
              </motion.button>
            </div>
            <p className="mt-2 text-center text-[12px] text-zinc-500">Download saves the receipt as an image · or tap it to hide buttons</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  )
}

