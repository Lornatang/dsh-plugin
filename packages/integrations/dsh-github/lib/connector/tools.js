import { z } from 'zod';
import { github, repository, webUrl } from './api.js';
export { z };
/** Explicit null on a nullable connector option means omission, never deletion. */
export function opt(value) {
    return value.nullish().transform(v => v ?? undefined);
}
export const str = z.string().min(1);
export const id = z.int().positive();
export const limit = id.max(1000).optional();
export const bool = z.boolean().optional();
export const repoName = str.describe('GitHub repository in owner/name format');
export const short = { repo_full_name: repoName };
export const full = { repository_full_name: repoName };
export const pr = { ...short, pr_number: id };
export const pull = { ...full, pr_number: id };
export const selector = { repository_full_name: opt(repoName), repository_url: opt(str), repository_id: opt(id) };
export const page = { page: opt(id), per_page: opt(id.max(100)) };
export const state = opt(z.enum(['open', 'closed']));
export const ok = { success: true };
// DSH uses a small JSON Schema dialect. Runtime Zod checks retain lengths,
// numeric bounds and other constraints that the host cannot express.
function project(schema) {
    const node = {};
    for (const key of ['type', 'description', 'enum', 'required', 'additionalProperties']) {
        const value = schema[key];
        if (key === 'type' && Array.isArray(value))
            node.oneOf = value.map(type => ({ type }));
        else if (value !== undefined && (typeof value !== 'object' || Array.isArray(value)))
            node[key] = value;
    }
    if (schema.properties)
        node.properties = Object.fromEntries(Object.entries(schema.properties).map(([key, child]) => [key, project(child)]));
    if (schema.items)
        node.items = project(schema.items);
    // Our unions consist of disjoint scalars, arrays and null.
    if (Array.isArray(schema.anyOf))
        node.oneOf = schema.anyOf.map(project);
    return node;
}
function define(write) {
    return (name, description, shape, run) => {
        const schema = z.strictObject(shape);
        const parameters = project(z.toJSONSchema(schema, { io: 'input' }));
        return {
            name, description, parameters, write,
            async run(api, args) {
                const parsed = schema.safeParse(args);
                if (!parsed.success)
                    throw new Error(name + ': invalid argument ' + parsed.error.issues.map(i => i.path.join('.') || 'object').join(', '));
                return run(api, parsed.data);
            },
        };
    };
}
export const read = define(false);
export const write = define(true);
export function display(title, url) {
    return { display_title: title, display_url: url, title, url };
}
export function fromUrl(input) {
    const url = webUrl(input);
    const match = url.hostname === 'github.com' ? /^\/([^/]+\/[^/]+)\/?$/.exec(url.pathname)
        : url.hostname === 'api.github.com' ? /^\/repos\/([^/]+\/[^/]+)\/?$/.exec(url.pathname) : undefined;
    if (!match?.[1])
        throw new Error('Expected a GitHub repository URL');
    const repo = match[1].replace(/\.git$/, '');
    repository(repo);
    return repo;
}
export function selected(args) {
    if ([args.repository_full_name, args.repository_url, args.repository_id].filter(Boolean).length !== 1)
        throw new Error('Specify exactly one repository selector');
    if (args.repository_full_name)
        return repository(args.repository_full_name);
    if (args.repository_id)
        return '/repositories/' + args.repository_id;
    if (args.repository_url)
        return repository(fromUrl(args.repository_url));
    throw new Error('Provide a repository name, ID or URL');
}
export function issueLink(repo, number) {
    return display(repo + '#' + number, github + '/' + repo + '/issues/' + number);
}
