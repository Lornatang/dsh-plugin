import assert from 'node:assert/strict'

export const name = 'dsh-bundle-probe'
export const inject = ['webServer', 'skills', 'tools', 'systemPrompt']
export const probePath = '/__dsh_bundle_probe'

async function assertSkill(ctx, name, packageName) {
  const skill = await ctx.skills.get(name)
  assert.ok(skill?.content.trim(), `Missing ${name} skill content`)
  assert.ok(skill.resourceBase?.path?.includes(packageName), `Unexpected source for ${name}`)
}

const checks = {
  '@lornatang/dsh-codex-security': async ctx => {
    for (const skill of ['security-scan', 'security-references', 'chain-findings', 'fix-finding-multipass']) {
      await assertSkill(ctx, skill, 'dsh-codex-security')
    }
    for (const tool of ['codex_security_inspect_setup', 'codex_security_start_deep_scan']) {
      assert.ok(ctx.tools.get(tool), `Missing registered tool ${tool}`)
    }
  },
  '@lornatang/dsh-superpowers': async ctx => {
    await assertSkill(ctx, 'brainstorming', 'dsh-superpowers')
    const { sections } = await ctx.systemPrompt.assemble()
    assert.ok(sections.some(section => section.name === 'superpowers:bootstrap' && section.text.trim()),
      'Missing Superpowers bootstrap prompt')
  },
}

export function apply(ctx) {
  const check = checks[process.env.DSH_BUNDLE_UNDER_TEST]
  assert.ok(check, 'No smoke check defined for the installed bundle')
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix', path: probePath, auth: 'required',
    async handler(_request, response) {
      try {
        await check(ctx)
        response.end('ok')
      } catch (error) {
        response.statusCode = 500
        response.end(error.message)
      }
    },
  }))
}
