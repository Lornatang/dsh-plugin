import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SkillRegistration } from '@deepseek-ai/dsh-skill'
import { PLUGIN_NAME, PACKAGE_NAME, SKILL_NAMES, VERSION } from './constants.js'
import { Config } from './config.js'
import type { Config as ConfigType } from './config.js'
import { SecurityService } from './service.js'
import { bindRoutes } from './routes.js'
import { registerSecurityTools } from './tools.js'
import type { PluginContext } from './types.js'
import { DeepCoordinator } from './deep-coordinator.js'
import { WorkerRegistry, registerWorkerTools } from './deep-worker.js'
import { DshWorkerHost } from './deep-host.js'
import type { DshPresets, DshSubagents } from './deep-host.js'

export const name = PLUGIN_NAME
export const inject = ['tools', 'skills']
export { Config }
export const version = VERSION
export { SecurityService }
export type { ConfigType }

/** Bundled skills use single-line metadata. Only declared skills can be registered. */
export function loadBundledSkills(packageRoot: string): SkillRegistration[] {
  return SKILL_NAMES.map(skillName => {
    const directory = join(packageRoot, 'skills', skillName)
    const file = join(directory, 'SKILL.md')
    const text = readFileSync(file, 'utf8')
    const header = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
    if (!header) throw new Error('Missing skill metadata: ' + skillName)
    const meta = Object.fromEntries([...header[1]!.matchAll(/^([\w-]+):[ \t]*(.+)$/gm)]
      .map(([, key, value]) => [key, value!.trim().replace(/^['"]|['"]$/g, '')]))
    if (meta.name !== skillName || !meta.description) throw new Error('Invalid skill metadata: ' + skillName)
    return {
      name: skillName,
      description: meta.description,
      source: 'bundled',
      ...(meta.whenToUse ? { whenToUse: meta.whenToUse } : {}),
      content: text.slice(header[0].length),
      path: file,
      resourceBase: { kind: 'directory', path: directory },
      invocation: { modelInvocable: meta['disable-model-invocation'] !== 'true', userInvocable: true },
      metadata: { plugin: PACKAGE_NAME },
    }
  })
}

function registerSkills(ctx: PluginContext, packageRoot: string): () => void {
  const disposers: (() => void)[] = []
  for (const skill of loadBundledSkills(packageRoot)) {
    try { disposers.push(ctx.skills.register(skill)) } catch (error) { ctx.logger.warn('codex-security: failed to register skill ' + skill.name + ': ' + String(error)) }
  }
  ctx.logger.info('codex-security: registered ' + disposers.length + ' skills')
  return () => { for (const dispose of disposers) { try { dispose() } catch { /* disposed */ } } }
}

export function apply(ctx: PluginContext, config: Partial<ConfigType> = {}): void {
  const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
  const service = new SecurityService(ctx, { config })
  let coordinator: DeepCoordinator | undefined
  ctx.effect(() => registerSecurityTools(ctx, service, () => coordinator), 'codex-security: tools')
  ctx.inject?.(['subagents', 'agentPresets'], (child) => {
    if (!child.on) return
    const registry = new WorkerRegistry()
    const host = new DshWorkerHost(child['subagents'] as DshSubagents, child['agentPresets'] as DshPresets)
    const runtime = new DeepCoordinator(service, registry, host)
    child.effect(() => {
      const unregister = registerWorkerTools(child as unknown as Parameters<typeof registerWorkerTools>[0], registry)
      coordinator = runtime
      return async () => {
        if (coordinator === runtime) coordinator = undefined
        await runtime.dispose()
        unregister()
        await host.dispose()
      }
    }, 'codex-security: Deep workers')
  })
  ctx.effect(() => registerSkills(ctx, packageRoot), 'codex-security: skills')
  ctx.effect(() => bindRoutes(ctx, service), 'codex-security: routes')
  ctx.logger.info('codex-security: ready (state dir will resolve on first scan)')
}

export default { name, inject, Config, apply }
