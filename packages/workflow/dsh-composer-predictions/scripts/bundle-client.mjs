import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'

const { name } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const { outputFiles } = await build({
  entryPoints: ['src/client/index.tsx'],
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  external: ['react', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives/client'],
  write: false,
})
await writeFile(new URL('../lib/client.js', import.meta.url),
  'window.__ModuleLoader__.load({id:' + JSON.stringify(name) + ',factory:(require)=>{\n' +
  'var module={exports:{}};var exports=module.exports;\n' + outputFiles[0].text +
  '\nreturn module.exports;\n}});\n')
