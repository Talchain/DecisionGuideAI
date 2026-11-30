/** Copy verbatim, or select the same text for manual copying if the clipboard is unavailable. */
export async function copyText(text: string, fallback: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      if (fallback?.isConnected) fallback.hidden = true
      return true
    }
  } catch {
    // Clipboard permission can be denied even when writeText exists.
  }

  if (fallback?.isConnected) {
    fallback.hidden = false
    fallback.focus()
    fallback.select()
  }
  return false
}
