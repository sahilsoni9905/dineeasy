/** Sound, vibration and notification for a new order. All work only while the panel is open. */

let audio: AudioContext | null = null
const PREFERENCE = 'order-sound'

export const soundWanted = () => localStorage.getItem(PREFERENCE) === 'on'
export const soundReady = () => audio?.state === 'running'

/** Browsers allow sound only after a tap, so this must be called from one. */
export async function turnSoundOn(): Promise<boolean> {
  try {
    audio ??= new AudioContext()
    await audio.resume()
  } catch {
    return false
  }
  localStorage.setItem(PREFERENCE, 'on')
  // Notifications exist only on https and localhost.
  if (window.isSecureContext && 'Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {})
  }
  return soundReady()
}

function beep() {
  if (!audio || !soundReady()) return
  for (const [start, pitch] of [[0, 880], [0.18, 1175], [0.36, 880]]) {
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    const at = audio.currentTime + start
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0.35, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.16)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + 0.17)
  }
}

export function alertNewOrder(message: string) {
  if (soundWanted()) beep()
  navigator.vibrate?.([200, 100, 200])
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(message, { tag: message })
    } catch {
      // some phone browsers only allow this from a service worker
    }
  }
}
