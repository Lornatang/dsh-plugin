import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { dismissKnownOnboarding, withTestBrowser } from '../../../../.github/browser-ui.mjs'

export async function verifyBrowser(launchUrl, temp) {
  await withTestBrowser(launchUrl, temp, async ({ send, evaluate }) => {
    const screenshot = async path => {
      if (!path) return
      const photo = await send('Page.captureScreenshot', { format: 'png' })
      await writeFile(path, Buffer.from(photo.data, 'base64'))
    }
    const waitFor = async (description, condition) => {
      for (let attempt = 0; attempt < 180; attempt++) {
        if (await evaluate('(' + dismissKnownOnboarding.toString() + ')()') === 'none' && await evaluate(condition)) return
        await delay(100)
      }
      const state = await evaluate(`({
        shortcuts: !!document.querySelector('[data-dsh-github-shortcuts]'),
        editable: !!document.querySelector('[data-composer-input][contenteditable=true]'),
        prompts: document.querySelectorAll('[data-dsh-github-prompts]:popover-open button').length,
        dialogs: document.querySelectorAll('[role=dialog]').length
      })`)
      throw new Error(`Timed out waiting for ${description}: ${JSON.stringify(state)}`)
    }
    const shortcuts = 'document.querySelector("[data-dsh-github-shortcuts]")'
    const editor = 'document.querySelector("[data-composer-input][contenteditable=true]")'
    await waitFor('GitHub shortcuts and editable draft', shortcuts + ' && !!' + editor)
    await evaluate(shortcuts + '.click()')
    const menu = 'document.querySelector("[data-dsh-github-prompts]:popover-open")'
    await waitFor('three GitHub prompts', menu + '?.querySelectorAll("button").length === 3')
    await screenshot(process.env.DSH_TEST_PROMPTS_SCREENSHOT)
    await evaluate(menu + '.querySelectorAll("button")[1].click()')
    await waitFor('editable review prompt', '/pull request/i.test(' + editor + '?.textContent)')
    assert.equal(await evaluate('!!' + menu), false)
    await evaluate(shortcuts + '.click()')
    await waitFor('reopening GitHub prompts', '!!' + menu)
    await evaluate(menu + '.querySelectorAll("button")[2].click()')
    await waitFor('existing draft preserved', '(/pull request/i.test(' + editor + '?.textContent) && /7 days/.test(' + editor + '?.textContent))')
    // A late onboarding dialog can unmount the panel. Check and act on the
    // same render, reopening settings only while the panel is absent.
    const inSettings = async (description, step) => {
      for (let i = 0; i < 300; i++) {
        const action = await evaluate(`(() => {
          const onboarding = (${dismissKnownOnboarding.toString()})();
          if (onboarding !== 'none') return { kind: onboarding };
          const root = document.querySelector('[data-dsh-github-settings]');
          if (root) {
            const button = label => [...root.querySelectorAll('button')].find(node => node.textContent.trim() === label);
            const result = (${step.toString()})(root, button);
            return result ? { kind: 'ready', result } : { kind: 'waiting' };
          }
          const visible = (node) => { const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight; };
          const github = [...document.querySelectorAll('button,[role=button],a,li')].find((node) => visible(node) && (node.textContent || '').trim() === 'GitHub');
          if (github) { github.click(); return { kind: 'selected' }; }
          const settings = [...document.querySelectorAll('button,[role=button],a,[role=menuitem]')].find((node) => { const label = (node.getAttribute('aria-label') || node.textContent || '').trim(); return visible(node) && (label.startsWith('设置') || label.startsWith('Settings') || label.includes('打开设置')); });
          if (settings) { settings.click(); return { kind: 'opened' }; }
          const account = [...document.querySelectorAll('button')].find((node) => /账号菜单|账户菜单|Account menu/i.test(node.getAttribute('aria-label') || ''));
          if (!account || !visible(account)) { const toggle = [...document.querySelectorAll('button')].find((node) => /打开侧边栏|Open sidebar/i.test(node.getAttribute('aria-label') || '') && visible(node)); if (toggle) toggle.click(); return { kind: 'waiting' }; }
          if (account.getAttribute('aria-expanded') === 'true') return { kind: 'waiting' };
          const r = account.getBoundingClientRect(); return { kind: 'account', x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()`)
        if (action.kind === 'ready') return action.result
        if (action.kind === 'account') {
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: action.x, y: action.y })
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: action.x, y: action.y })
        }
        await delay(action.kind === 'account' ? 300 : 100)
      }
      const detail = await evaluate(`(() => ({ buttons: [...document.querySelectorAll('button,[role=button],a,[role=menuitem]')].map(n => ({ text:(n.textContent || '').trim().slice(0,50), aria:n.getAttribute('aria-label'), title:n.getAttribute('title'), expanded:n.getAttribute('aria-expanded') })).filter(v => v.text || v.aria || v.title).slice(-60), dialogs: [...document.querySelectorAll('[role=dialog]')].map(n => ({ text:n.innerText.slice(0,300), hidden:n.getAttribute('aria-hidden') })) }))()`)
      throw new Error(`Timed out waiting for ${description}: ${JSON.stringify(detail)}`)
    }
    const panel = await inSettings('connected GitHub controls', (root, button) => {
      if (!root.querySelector('[role=status]')?.textContent.includes('Connected') ||
          !root.querySelector('#dsg-token') || !button('Connect with GitHub')) return
      return root.innerText
    })
    assert.ok(panel.includes('Connected'), 'GitHub status must be in English')
    assert.match(panel, /@octocat/)
    assert.match(panel, /89 tools/)
    await screenshot(process.env.DSH_TEST_SCREENSHOT)
    assert.ok(panel.includes('Connect with GitHub CLI'), 'GitHub action must be in English')
    assert.doesNotMatch(panel, /[\u3400-\u9fff]/u, 'GitHub settings must be in English')
    await evaluate(`(() => {
      const realFetch = window.fetch;
      const realOpen = window.open;
      let mockState = 'ready';
      window.__githubBrowserTest = { opened: '', restore: () => { window.fetch = realFetch; window.open = realOpen; } };
      window.open = (url) => { window.__githubBrowserTest.opened = String(url); return null; };
      window.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input.url;
        const snapshot = () => ({ ok: true, status: mockState, toolCount: 0, readOnly: false, oauthAvailable: true,
          authorization: mockState === 'authorizing' ? { userCode: 'ABCD-EFGH', verificationUri: 'https://github.com/login/device' } : undefined });
        if (url.endsWith('/plugins/github/connect') && JSON.parse(init.body).source === 'oauth') { mockState = 'authorizing'; return Response.json(snapshot()); }
        if (url.endsWith('/plugins/github/cancel') && mockState === 'authorizing') { mockState = 'idle'; return Response.json(snapshot()); }
        if (url.endsWith('/plugins/github/status')) {
          if (mockState !== 'ready') return Response.json(snapshot());
          const response = await realFetch(input, init); const value = await response.json(); value.oauthAvailable = true; value.requiredScopes = ['workflow']; return Response.json(value);
        }
        return realFetch(input, init);
      };
    })()`)
    await inSettings('status refresh', (_root, button) => {
      const refresh = button('Refresh status')
      if (!refresh || refresh.disabled) return
      refresh.click()
      return true
    })
    await inSettings('enabled authorization with required workflow scope', (root, button) => {
      const connect = button('Connect with GitHub')
      if (!connect || connect.disabled || !root.innerText.includes('additional permissions: workflow')) return
      connect.click()
      return true
    })
    const opened = await inSettings('verification code and cancel action', (root, button) => {
      const cancel = button('Cancel')
      if (!cancel || cancel.disabled || !root.innerText.includes('ABCD-EFGH')) return
      cancel.click()
      return { url: window.__githubBrowserTest.opened }
    })
    assert.equal(opened.url, 'https://github.com/login/device')
    await inSettings('idle status after cancellation', root =>
      root.querySelector('[role=status]')?.textContent.includes('Not connected'))
    await evaluate(`window.__githubBrowserTest.restore()`)
    if (process.env.DSH_TEST_LANGUAGE) {
      const language = await evaluate('navigator.language')
      assert.ok(language.toLowerCase().startsWith(process.env.DSH_TEST_LANGUAGE.toLowerCase()), 'browser language override must apply')
    }
    console.log('Chrome: GitHub composer prompts, draft preservation, settings and authorization controls passed.')
  })
}
