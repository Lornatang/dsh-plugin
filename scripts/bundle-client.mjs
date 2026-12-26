import { readFile, rm, writeFile } from 'node:fs/promises'

// npm runs this in the plugin directory. The host supplies the module loader.
const { name } = JSON.parse(await readFile('package.json', 'utf8'))
const compiled = (await readFile('lib/client-build/index.js', 'utf8')).replace(/[\t ]+$/gm, '')
await writeFile('lib/client.js', `window.__ModuleLoader__.load({id:${JSON.stringify(name)},factory:(require)=>{
var module={exports:{}};var exports=module.exports;
${compiled}
return module.exports;
}});
`)
await rm('lib/client-build', { recursive: true })
