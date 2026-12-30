import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dismissKnownOnboarding, withTestBrowser } from '../../../../.github/browser-ui.mjs'
import { createDshTest, packBundle, stopServer } from '../../../../.github/dsh-test.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = await mkdtemp(join(tmpdir(), 'dsh-composer-predictions-'))
const env = { ...process.env, HOME: join(temp, 'home'), DSH_HOME: join(temp, 'dsh-home') }
const dsh = createDshTest(temp, env)
let server
let output = ''

async function waitFor(read, message) {
  const deadline = Date.now() + 45000
  while (Date.now() < deadline) {
    const result = await read()
    if (result) return result
    if (server?.exitCode !== null) throw new Error('DSH exited while waiting for ' + message)
    await delay(100)
  }
  throw new Error('Timed out waiting for ' + message)
}

try {
  await mkdir(env.HOME)
  const version = await dsh.version()
  await dsh.add('web', await packBundle(root, temp))

  const llm = createRequire(import.meta.url).resolve('@deepseek-ai/dsh-llm')
  env.DSH_PREDICTION_TEST_LLM = pathToFileURL(llm).href
  await copyFile(new URL('../tests/model-fixture.mjs', import.meta.url), join(temp, 'model-fixture.mjs'))
  const patch = join(temp, 'fixture.yml')
  await writeFile(patch, `- insert:
    - id: prediction-model-fixture
      name: ./model-fixture.mjs
- id: agent-default-model
  config:
    provider: prediction-test
    model: prediction-test
- id: ui-settings-models
  config:
    credentialOnboarding: false
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(join(temp, 'Documents'))}
`)
  server = dsh.start(['web', '--patch', patch])
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { output += data })
  server.once('error', error => { output += error.message })
  const launch = await waitFor(() => output.match(/https?:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/)?.[0], 'the DSH web profile')
  const unauthenticated = await fetch(new URL('/plugins/composer-predictions?session=unavailable', launch), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
  })
  assert.ok([401, 403].includes(unauthenticated.status))

  let checkedBrowser = false
  await withTestBrowser(launch, temp, async ({ evaluate, send }) => {
    const input = "document.querySelector('[data-composer-input][contenteditable=true]')"
    const ghost = "document.querySelector('[data-dsh-composer-prediction]')"
    const dismissOnboarding = () => evaluate('(' + dismissKnownOnboarding.toString() + ')()')
    const focus = async () => {
      try {
        await waitFor(async () => {
          if (await dismissOnboarding() !== 'none') return false
          return evaluate('(() => { const input = ' + input + '; input?.focus(); return !!input; })()')
        }, 'an editable composer')
      } catch (error) {
        const state = await evaluate(`(() => ({
          editors: [...document.querySelectorAll('[data-composer-input]')].map(node => ({
            editable: node.isContentEditable, phase: node.dataset.phase, label: node.getAttribute('aria-label'),
          })),
          dialogs: [...document.querySelectorAll('[role=dialog]')].map(node => node.innerText.slice(0, 100)),
        }))()`).catch(() => null)
        if (state) console.error('DSH browser state:', JSON.stringify(state))
        throw error
      }
    }
    const key = async value => {
      const code = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, ArrowRight: 39 }[value]
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: value, code: value, windowsVirtualKeyCode: code })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: value, code: value, windowsVirtualKeyCode: code })
    }
    const type = text => send('Input.insertText', { text })
    const clearDraft = async () => {
      const selectAll = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: process.platform === 'darwin' ? 4 : 2 }
      await send('Input.dispatchKeyEvent', { ...selectAll, type: 'rawKeyDown', commands: ['SelectAll'] })
      await send('Input.dispatchKeyEvent', { ...selectAll, type: 'keyUp' })
      await key('Backspace')
      await waitFor(() => evaluate(input + '?.textContent.trim() === ""'), 'the cleared draft')
      // Lexical suppresses a trailing insertText in the same selection-delete
      // transaction. CDP's Input.insertText has no keydown to reset that guard.
      await evaluate('new Promise(resolve => setTimeout(resolve, 0))')
    }
    const calls = label => output.split('[prediction-fixture] ' + label).length - 1
    const sendDraft = async value => { await focus(); await type(value); await key('Enter') }
    const setting = "document.querySelector('[data-dsh-prediction-setting] button[role=switch]')"
    const settingState = setting + '?.getAttribute("aria-checked")'
    const hint = ghost + '?.querySelector("[data-dsh-prediction-hint]")'
    const openSettings = async () => waitFor(async () => {
      if (await dismissOnboarding() !== 'none') return false
      const action = await evaluate(`(() => {
        if (${setting}) return { kind: 'ready' };
        const visible = node => {
          const r = node.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
        };
        const panel = document.querySelector('[data-shortcut-modal="settings"]');
        if (panel) {
          const general = [...panel.querySelectorAll('nav button')].find(node => /^(General|常规|通用设置|通用)$/.test(node.textContent.trim()));
          if (general?.getAttribute('aria-current') !== 'true') general?.click();
          return { kind: 'waiting' };
        }
        const owner = [...document.querySelectorAll('button,[role=button],a,[role=menuitem]')].find(node =>
          visible(node) && /^(Settings|设置)|打开设置/i.test((node.getAttribute('aria-label') || node.textContent).trim()));
        if (owner) { owner.click(); return { kind: 'waiting' }; }
        const account = [...document.querySelectorAll('button')].find(node =>
          visible(node) && /Account menu|账号菜单|账户菜单/i.test(node.getAttribute('aria-label') || ''));
        if (!account) {
          const sidebar = [...document.querySelectorAll('button')].find(node =>
            visible(node) && /打开侧边栏|Open sidebar/i.test(node.getAttribute('aria-label') || ''));
          sidebar?.click();
          return { kind: 'waiting' };
        }
        if (account.getAttribute('aria-expanded') === 'true') return { kind: 'waiting' };
        const r = account.getBoundingClientRect();
        return { kind: 'account', x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`)
      if (action.kind === 'account') {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: action.x, y: action.y })
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: action.x, y: action.y })
      }
      return action.kind === 'ready'
    }, 'the Composer settings switch')

    await sendDraft('Summarize the project outline.')
    const prediction = await waitFor(() => evaluate(ghost + '?.querySelector("span")?.textContent'), 'the suggested draft')
    assert.equal(prediction, 'Turn the outline into a short project update.')
    assert.equal(await evaluate(ghost + '?.closest("[data-composer-overlay]") !== null'), true)
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-composer-placeholder]')).visibility`), 'hidden')
    const box = await evaluate(`(() => {
      const ghost = document.querySelector('[data-dsh-composer-prediction]').getBoundingClientRect();
      const editor = document.querySelector('[data-composer-input]');
      const input = editor.getBoundingClientRect();
      const style = getComputedStyle(editor);
      return { ghostTop: ghost.top, ghostLeft: ghost.left, ghostRight: ghost.right,
        inputTop: input.top, inputLeft: input.left, inputRight: input.right,
        paddingTop: parseFloat(style.paddingTop), paddingLeft: parseFloat(style.paddingLeft) };
    })()`)
    assert.ok(Math.abs(box.ghostTop - (box.inputTop + box.paddingTop - 1)) <= 2, 'suggestion stays on the input line')
    assert.ok(Math.abs(box.ghostLeft - (box.inputLeft + box.paddingLeft)) <= 2, 'suggestion aligns with input padding')
    assert.ok(box.ghostRight <= box.inputRight, 'suggestion stays inside the input text area')
    assert.match(await evaluate(hint + '?.textContent'), /Press Tab to accept|按 Tab.*接受/i)
    assert.equal(await evaluate(ghost + '.querySelector("button")'), null, 'the shortcut hint is passive')
    assert.equal(await evaluate(input + '?.textContent.trim()'), '')
    let editorColor
    for (const theme of ['light', 'dark']) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })
      await waitFor(() => evaluate(`document.body.hasAttribute('data-ds-dark-theme') === ${theme === 'dark'}`), `the ${theme} theme`)
      const colors = await evaluate(`(() => ({
        editor: getComputedStyle(${input}).color,
        placeholder: getComputedStyle(document.querySelector('[data-composer-placeholder]')).color,
        suggestion: getComputedStyle(${ghost}.querySelector('span')).color,
        hint: getComputedStyle(${hint}).color,
      }))()`)
      assert.equal(colors.suggestion, colors.placeholder, `suggestion matches the placeholder in the ${theme} theme`)
      assert.notEqual(colors.suggestion, colors.editor, `suggestion is distinct from draft text in the ${theme} theme`)
      assert.notEqual(colors.suggestion, colors.hint, `shortcut remains distinct from the suggestion in the ${theme} theme`)
      editorColor = colors.editor
    }
    const beforeAccept = calls('conversation')
    const beforeRestore = calls('prediction')
    const ime = await evaluate(`(() => {
      const editor = ${input}
      const preview = ${ghost}
      const down = (key, keyCode, isComposing) => editor.dispatchEvent(new KeyboardEvent('keydown', {
        key, keyCode, isComposing, bubbles: true, cancelable: true,
      }))
      down('Process', 229, false)
      const masked = getComputedStyle(preview).visibility === 'hidden'
      editor.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      down('Enter', 13, true)
      editor.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      // Some IMEs deliver the final candidate-selection key after compositionend.
      down('Enter', 13, false)
      return { masked, draft: editor.textContent }
    })()`)
    assert.deepEqual(ime, { masked: true, draft: '' }, 'IME candidate selection leaves the prediction unaccepted')
    await waitFor(() => evaluate(`${ghost} && getComputedStyle(${ghost}).visibility === 'visible'`), 'visible prediction after IME cancellation')
    assert.equal(await evaluate(input + '?.textContent'), '', 'the IME confirmation key never inserts the draft')
    await type('My own draft')
    await waitFor(() => evaluate('!' + ghost), 'hidden suggestion while typing')
    await key('ArrowRight')
    assert.equal(await evaluate(input + '?.textContent.trim()'), 'My own draft')
    await clearDraft()
    await waitFor(() => evaluate(ghost + '?.querySelector("span")?.textContent === ' + JSON.stringify(prediction)), 'prediction restored after clearing manual input')
    assert.ok(await evaluate('!!' + hint), 'typing does not count as acceptance')
    assert.equal(calls('prediction'), beforeRestore, 'typing and clearing should not regenerate the suggestion')
    await key('Tab')
    await waitFor(() => evaluate(input + '?.textContent.includes(' + JSON.stringify(prediction) + ')'), 'the accepted editable draft')
    await waitFor(() => evaluate('!' + ghost), 'the suggestion overlay removed after accepting')
    assert.equal(await evaluate(`getComputedStyle(${input}).color`), editorColor)
    await type(' Include the review date.')
    await waitFor(() => evaluate(input + '?.textContent.includes("Include the review date.")'), 'editing the draft')
    await clearDraft()
    await waitFor(() => evaluate(ghost + '?.querySelector("span")?.textContent === ' + JSON.stringify(prediction)), 'the original prediction restored after clearing the draft')
    assert.equal(await evaluate('!' + hint), true, 'Restoring a prediction does not restore the first-use Tab hint')
    assert.equal(calls('prediction'), beforeRestore, 'Restoring a prediction reuses the original suggestion')
    await key('ArrowRight')
    await waitFor(() => evaluate(input + '?.textContent.trim() === ' + JSON.stringify(prediction)), 'ArrowRight acceptance')
    await clearDraft()
    await waitFor(() => evaluate('!!' + ghost), 'prediction before Enter acceptance')
    await key('Enter')
    await waitFor(() => evaluate(input + '?.textContent.trim() === ' + JSON.stringify(prediction)), 'Enter acceptance')
    assert.equal(calls('conversation'), beforeAccept, 'Accepting a prediction must not send it')
    await key('Enter')
    await waitFor(() => evaluate('!!' + ghost), 'a prediction after the next sent draft')
    assert.equal(await evaluate('!' + hint), true, 'The Tab hint disappears after the first keyboard accept')
    await key('Escape')
    await waitFor(() => evaluate('!' + ghost), 'dismissal')
    await type('x')
    await clearDraft()
    assert.equal(await evaluate('!!' + ghost), false, 'Escape dismisses the prediction for this turn')
    assert.equal(await evaluate(input + '?.textContent.trim()'), '')

    await sendDraft('Please wait for the prediction.')
    await waitFor(() => calls('predicting') >= 3, 'the delayed prediction request')
    await type('My own follow-up')
    await waitFor(() => calls('cancelled') >= 1, 'cancellation of the abandoned prediction request')
    assert.equal(await evaluate('!!' + ghost), false)
    assert.equal(await evaluate(input + '?.textContent.trim()'), 'My own follow-up')

    await type(' Please skip the prediction.')
    await key('Enter')
    await waitFor(() => calls('prediction') >= 3, 'a skipped suggestion from the model')
    assert.equal(await evaluate('!!' + ghost), false)
    await sendDraft('Show a long prediction.')
    await waitFor(() => evaluate(ghost + '?.textContent.includes("负责人回复")'), 'a long suggestion')
    for (const width of [960, 550]) {
      await send('Emulation.setDeviceMetricsOverride', { mobile: false, width, height: 800, deviceScaleFactor: 1 })
      await waitFor(() => evaluate(`(() => {
        const overlay = ${ghost}
        if (!overlay) return false
        const text = overlay.querySelector('span')
        const editor = ${input}
        const box = overlay.getBoundingClientRect()
        const rect = editor.getBoundingClientRect()
        const style = getComputedStyle(editor)
        return box.height > parseFloat(style.lineHeight) && box.bottom <= rect.bottom + 1
          && Math.abs(box.left - rect.left - parseFloat(style.paddingLeft)) < 1
          && Math.abs(box.top - rect.top - parseFloat(style.paddingTop)) < 1
          && text.getClientRects().length > 1 && box.right <= rect.right
      })()`), 'wrapped prediction within the input at width ' + width)
    }
    await send('Emulation.setDeviceMetricsOverride', { mobile: false, width: 320, height: 800, deviceScaleFactor: 1 })
    // Font metrics differ across runners. Exercise DSH's height cap explicitly
    // so a 280-character draft must overflow even with narrow fallback glyphs.
    const cardStyle = input + '.closest("[data-composer-card]").style'
    await evaluate(`${cardStyle}.setProperty('--dsh-composer-text-max-height', '3lh')`)
    await waitFor(() => evaluate(`(() => {
      const preview = ${ghost}
      const scroll = ${input}.closest('[data-input-scroll]')
      return preview.getBoundingClientRect().width < 320 && preview.scrollHeight > preview.clientHeight
        && scroll.scrollHeight > scroll.clientHeight
    })()`), 'overflowing prediction and scrollable editor in the narrow composer')
    await evaluate(`(() => {
      const scroll = ${input}.closest('[data-input-scroll]')
      scroll.scrollTop = scroll.scrollHeight
    })()`)
    await waitFor(() => evaluate(`(() => {
      const preview = ${ghost}
      return preview.scrollTop > 0 && preview.scrollTop + preview.clientHeight >= preview.scrollHeight - 1
    })()`), 'the end of the suggestion in a narrow composer')
    await evaluate(`${cardStyle}.removeProperty('--dsh-composer-text-max-height')`)
    await send('Emulation.clearDeviceMetricsOverride')
    await key('Escape')
    console.log('Desktop composer checks passed.')

    await openSettings()
    assert.equal(await evaluate(`!!${setting}?.closest('[data-slot="settings.general.group.interaction.item"]')`), true)
    assert.equal(await evaluate(settingState), 'true')
    await evaluate(setting + '.click()')
    await waitFor(() => evaluate(settingState + ' === "false"'), 'the disabled preference')
    await send('Page.reload')
    await openSettings()
    assert.equal(await evaluate(settingState), 'false', 'The preference must survive a reload')
    await evaluate(setting + '.click()')
    await waitFor(() => evaluate(settingState + ' === "true"'), 'the re-enabled preference')
    console.log('Settings switch and persistence passed.')

    await send('Page.reload')
    await sendDraft('Suggest another follow-up after reloading.')
    await waitFor(() => evaluate('!!' + ghost), 'a prediction after reloading')
    assert.equal(await evaluate('!' + hint), true, 'The hidden Tab hint must survive a reload')
    await key('Tab')
    await waitFor(() => evaluate(input + '?.textContent.trim() === ' + JSON.stringify(prediction)), 'Tab accept without a hint')
    await clearDraft()
    await waitFor(() => evaluate('!!' + ghost), 'restored suggestion before switching devices')

    await send('Network.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    })
    await send('Emulation.setDeviceMetricsOverride', { mobile: true, width: 390, height: 844, deviceScaleFactor: 2 })
    await send('Emulation.setTouchEmulationEnabled', { enabled: true })
    // Start with a fresh first-use preference on the simulated second device.
    await evaluate('localStorage.removeItem("dsh-composer-predictions:tab-hint-seen")')
    await send('Page.reload')
    await focus()
    await type('Suggest a useful follow-up on mobile.')
    await waitFor(() => evaluate(`(() => {
      const editor = ${input};
      const button = [...(editor?.closest('[data-composer-card]')?.querySelectorAll('button[aria-label]') || [])]
        .find(node => !node.disabled && /^(send|发送)\\b|^发送/i.test(node.getAttribute('aria-label')));
      button?.click();
      return !!button;
    })()`), 'the mobile Send button')
    await waitFor(() => evaluate(hint + '?.textContent.match(/Space|空格/)?.[0]'), 'the mobile Space hint')
    const beforeMobileAccept = calls('conversation')
    await focus()
    await type('　')
    await waitFor(() => evaluate(input + '?.textContent.trim() === ' + JSON.stringify(prediction)), 'the mobile draft accepted with full-width Space')
    await clearDraft()
    await waitFor(() => evaluate('!!' + ghost), 'mobile suggestion restored after clearing')
    assert.equal(await evaluate('!' + hint), true, 'the mobile shortcut hint disappears after acceptance')
    await type(' ')
    await waitFor(() => evaluate(input + '?.textContent.trim() === ' + JSON.stringify(prediction)), 'the mobile draft accepted with Space')
    assert.equal(calls('conversation'), beforeMobileAccept, 'Accepting the mobile prediction must not send it')
    checkedBrowser = true
  })
  assert.ok(checkedBrowser, 'Chrome is required to verify Composer Predictions')
  console.log('DSH ' + version + ': Chrome verified Tab, ArrowRight, Enter, mobile spaces, IME, wrapping, scrolling, restoration, dismissal, cancellation, skipping and settings.')
} catch (error) {
  const diagnostics = output.split('\n').filter(line => /error|warning|fixture/i.test(line) && !/token|https?:\/\//i.test(line)).slice(-16)
  if (diagnostics.length) console.error(diagnostics.join('\n'))
  throw error
} finally {
  await stopServer(server)
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
