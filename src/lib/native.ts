import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export const isNative = Capacitor.isNativePlatform()

export function tap(kind: 'light' | 'medium' | 'success' | 'warning' = 'light') {
  if (!isNative) return
  const p =
    kind === 'success'
      ? Haptics.notification({ type: NotificationType.Success })
      : kind === 'warning'
        ? Haptics.notification({ type: NotificationType.Warning })
        : Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light })
  p.catch(() => {})
}

/**
 * Save a file.
 * Android: saves a copy in Documents/MoneyTracker (visible in the Files app), then opens the share sheet
 * (Drive, WhatsApp…). Browser: normal download.
 * Returns where it was saved, so the UI can tell the user.
 */
export async function saveFile(name: string, base64: string, mime: string): Promise<{ savedTo?: string; shared: boolean }> {
  if (!isNative) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
    return { savedTo: 'Downloads', shared: false }
  }

  let savedTo: string | undefined
  const writeDocs = () => Filesystem.writeFile({ path: `MoneyTracker/${name}`, data: base64, directory: Directory.Documents, recursive: true })
  try {
    await writeDocs()
    savedTo = `Documents/MoneyTracker/${name}`
  } catch {
    // Android 10 and older need storage permission for Documents
    try {
      const perm = await Filesystem.requestPermissions()
      if (perm.publicStorage === 'granted') { await writeDocs(); savedTo = `Documents/MoneyTracker/${name}` }
    } catch { /* fall through to share */ }
  }

  let shared = false
  let shareError: unknown
  try {
    const res = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache })
    await Share.share({ title: name, dialogTitle: 'Save or send file', files: [res.uri] })
    shared = true
  } catch (e) {
    shareError = e
  }

  if (!savedTo && !shared) {
    const msg = shareError instanceof Error ? shareError.message : String(shareError ?? '')
    if (/cancel/i.test(msg)) return { shared: false }
    throw new Error(`Could not save the file${msg ? `: ${msg}` : ''}`)
  }
  return { savedTo, shared }
}

export const textToBase64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin)
}

/** Copy text to the clipboard (works in the Android app and browsers) */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}
