import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import Cropper, { type Area } from 'react-easy-crop'
import { ZoomIn, ZoomOut, RotateCw } from 'lucide-react'
import { Button, useBackClose } from '@/components/ui'
import { tap } from '@/lib/native'

/** Read a picked image file into a data URL */
export function readImage(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

async function cropToDataUrl(src: string, area: Area, rotation: number, size = 640) {
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src })
  // draw the (rotated) source onto a big canvas, then cut the crop area out of it
  const rad = (rotation * Math.PI) / 180
  const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad))
  const bw = img.width * cos + img.height * sin, bh = img.width * sin + img.height * cos
  const big = document.createElement('canvas')
  big.width = bw; big.height = bh
  const bctx = big.getContext('2d')!
  bctx.translate(bw / 2, bh / 2); bctx.rotate(rad); bctx.drawImage(img, -img.width / 2, -img.height / 2)
  const out = document.createElement('canvas')
  out.width = size; out.height = size
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(big, area.x, area.y, area.width, area.height, 0, 0, size, size)
  return out.toDataURL('image/png')
}

/** Full-screen square cropper for the payment QR */
export function QrCrop({ src, onCancel, onDone }: { src: string; onCancel: () => void; onDone: (dataUrl: string) => void }) {
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [area, setArea] = useState<Area | null>(null)
  const [busy, setBusy] = useState(false)
  const onComplete = useCallback((_: Area, px: Area) => setArea(px), [])
  useBackClose(true, onCancel)

  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[80] flex flex-col bg-black">
      <div className="px-5 text-center" style={{ paddingTop: 'calc(var(--sat) + 18px)' }}>
        <div className="text-[17px] font-bold">Crop your scanner</div>
        <div className="mt-1 text-[13px] text-zinc-500">Drag and pinch so only the QR code is inside the square</div>
      </div>
      <div className="relative mt-4 flex-1">
        <Cropper
          image={src} crop={crop} zoom={zoom} rotation={rotation} aspect={1} minZoom={0.5} maxZoom={6}
          restrictPosition={false} showGrid
          onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={onComplete}
          style={{ cropAreaStyle: { border: '2px solid #bef264', boxShadow: '0 0 0 9999px rgba(0,0,0,.72)', borderRadius: 18 } }}
        />
      </div>
      <div className="space-y-4 px-5 pt-4" style={{ paddingBottom: 'calc(var(--sab) + 18px)' }}>
        <div className="flex items-center gap-3">
          <ZoomOut className="size-5 text-zinc-500" />
          <input type="range" min={0.5} max={6} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-lime-300" />
          <ZoomIn className="size-5 text-zinc-500" />
          <button onClick={() => { tap(); setRotation((r) => (r + 90) % 360) }} aria-label="Rotate" className="ml-1 grid size-10 place-items-center rounded-full bg-white/10"><RotateCw className="size-5" /></button>
        </div>
        <div className="flex gap-2">
          <Button variant="soft" className="flex-1" onClick={onCancel}>Cancel</Button>
          <Button className="flex-1" loading={busy} onClick={async () => {
            if (!area) return
            setBusy(true)
            try { onDone(await cropToDataUrl(src, area, rotation)) } finally { setBusy(false) }
          }}>Use this</Button>
        </div>
      </div>
    </motion.div>,
    document.body,
  )
}
