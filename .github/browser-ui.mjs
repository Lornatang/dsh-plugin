import { launchTestBrowser } from './chrome-launch.mjs'

export async function withTestBrowser(launchUrl, temp, check) {
  const chrome = await launchTestBrowser(temp)
  if (!chrome) return
  let socket
  try {
    const response = await fetch(`http://127.0.0.1:${chrome.port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error(`Chrome could not create a test tab: HTTP ${response.status}`)
    const target = await response.json()
    socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('Chrome debugging connection timed out')), 15000)
      const finish = (error) => {
        clearTimeout(timer)
        socket.removeEventListener('open', opened)
        socket.removeEventListener('error', failed)
        socket.removeEventListener('close', closed)
        if (error) reject(error)
        else resolve()
      }
      const opened = () => finish()
      const failed = () => finish(new Error('Chrome debugging connection failed'))
      const closed = () => finish(new Error('Chrome debugging connection closed before opening'))
      socket.addEventListener('open', opened, { once: true })
      socket.addEventListener('error', failed, { once: true })
      socket.addEventListener('close', closed, { once: true })
    })
    const pending = new Map()
    let id = 0
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      const waiter = pending.get(message.id)
      if (waiter) {
        pending.delete(message.id)
        clearTimeout(waiter.timer)
        if (message.error) waiter.reject(new Error(message.error.message))
        else waiter.resolve(message.result)
      }
    })
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const next = ++id
      const timer = setTimeout(() => { pending.delete(next); reject(new Error(`browser command timed out: ${method}`)) }, 15000)
      pending.set(next, { resolve, reject, timer })
      socket.send(JSON.stringify({ id: next, method, params }))
    })
    const evaluate = async (expression) => {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.text)
      return response.result.value
    }
    await send('Page.enable')
    if (process.env.DSH_TEST_THEME) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: process.env.DSH_TEST_THEME }] })
    if (process.env.DSH_TEST_LANGUAGE) {
      const version = await send('Browser.getVersion')
      await send('Network.setUserAgentOverride', { userAgent: version.userAgent, acceptLanguage: process.env.DSH_TEST_LANGUAGE })
    }
    await send('Page.bringToFront')
    await send('Page.navigate', { url: launchUrl })
    await check({ send, evaluate })
  } finally {
    socket?.close()
    await chrome.close()
  }
}

/** Dismiss only known DSH onboarding dialogs; leave all other dialogs alone. */
export function dismissKnownOnboarding(doc = document) {
  const visible = (node) => node.getAttribute('aria-hidden') !== 'true' && node.getClientRects().length > 0
  for (const dialog of doc.querySelectorAll('[role=dialog]')) {
    if (!visible(dialog)) continue
    const text = dialog.innerText || ''
    const preview = /\u9884\u89c8\u7248\u8bf4\u660e|Preview Notice/i.test(text)
    const welcome = /\u5f00\u59cb\u4f7f\u7528|Get started/i.test(text)
    if (!preview && !welcome) continue
    const buttons = [...dialog.querySelectorAll('button')].filter((button) => visible(button) && !button.disabled)
    let button
    if (preview) {
      button = buttons.find((item) => /^(\u7ee7\u7eed|Continue)$/i.test((item.textContent || '').trim()))
    } else {
      button = buttons.find((item) => /^(\u5173\u95ed|Close|Dismiss)$/i.test(item.getAttribute('aria-label') || item.getAttribute('title') || ''))
      if (!button) {
        const unnamed = buttons.filter((item) => !(item.textContent || '').trim() && !item.getAttribute('aria-label') && !item.getAttribute('title'))
        if (unnamed.length === 1) button = unnamed[0]
      }
    }
    if (!button) return 'waiting'
    button.click()
    return 'dismissed'
  }
  return 'none'
}
