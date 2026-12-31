import { github, part, repository, webUrl } from './api.js';
import { opt, id, ok, read, short, str, write } from './tools.js';
const run = { ...short, run_id: id };
const job = { ...short, job_id: id };
const commit = { ...short, commit_sha: str };
const runUrl = (a) => repository(a.repo_full_name) + '/actions/runs/' + a.run_id;
const jobUrl = (a) => repository(a.repo_full_name) + '/actions/jobs/' + a.job_id;
function sourcePath(value) {
    const url = webUrl(value);
    const match = /^\/([\w.-]+\/[\w.-]+)\/(issues|pull)\/(\d+)(?:\/files)?\/?$/.exec(url.pathname);
    if (!match || url.origin !== github)
        throw new Error('Expected a GitHub issue, pull request or comment permalink');
    const root = repository(match[1]);
    const issue = root + '/issues/' + match[3];
    const pull = root + '/pulls/' + match[3];
    if (!url.hash)
        return match[2] === 'pull' ? pull : issue;
    const anchor = /^#(issuecomment-|discussion_r|pullrequestreview-|pullrequestreviewcomment-)(\d+)$/.exec(url.hash);
    if (!anchor)
        throw new Error('Unrecognized GitHub comment or review link');
    if (anchor[1] === 'issuecomment-')
        return root + '/issues/comments/' + anchor[2];
    if (anchor[1] === 'pullrequestreview-')
        return pull + '/reviews/' + anchor[2];
    return root + '/pulls/comments/' + anchor[2];
}
async function attachment(api, a) {
    const url = webUrl(a.url);
    if (url.hostname === 'private-user-images.githubusercontent.com') {
        const { bytes } = await api.download(url);
        return { content: bytes.toString('base64') };
    }
    const asset = /^\/user-attachments\/assets\/([\w-]+)$/.exec(url.pathname);
    if (!a.source_url || !asset || url.origin !== github || url.search || url.hash)
        throw new Error('Provide an attachment link and its source_url');
    const { body } = await api.json(sourcePath(a.source_url));
    if (typeof body !== 'string' || !body.includes(a.url))
        throw new Error('Attachment not found in the referenced GitHub content');
    const { bytes, mime } = await api.download(url);
    if (!/^(?:image|video)\//.test(mime))
        throw new Error('Expected an image or video attachment');
    const ext = mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'bin';
    return { file_uri: await api.downloads.save(bytes, asset[1] + '.' + ext, mime, api.signal) };
}
export const actions = [
    read('fetch_commit_workflow_runs', 'Look up GitHub Actions runs for a commit SHA and optional event such as push or pull_request.', { ...commit, event: str.optional() }, async (api, a) => ({ workflow_runs: await api.list(repository(a.repo_full_name) + '/actions/runs', { head_sha: a.commit_sha, event: a.event }, 'workflow_runs') })),
    read('get_commit_combined_status', 'Inspect combined commit status and individual checks reported via the statuses API.', commit, async (api, a) => api.json(repository(a.repo_full_name) + '/commits/' + part(a.commit_sha) + '/status')),
    read('fetch_workflow_run_jobs', 'List all jobs for the latest attempt of a workflow run. Use job IDs to inspect steps and logs.', run, async (api, a) => ({ jobs: await api.list(runUrl(a) + '/jobs', { filter: 'latest' }, 'jobs') })),
    read('fetch_workflow_job_steps', 'Get job steps and their conclusions.', job, async (api, a) => ({ steps: (await api.json(jobUrl(a))).steps ?? [] })),
    read('fetch_workflow_job_logs', 'Download and decode GitHub Actions job logs.', job, async (api, a) => ({ content: (await api.download(jobUrl(a) + '/logs')).bytes.toString('utf8') })),
    read('fetch_workflow_run_artifacts', 'List artifacts for a workflow run, optionally filtered by name.', { ...run, name: opt(str) }, async (api, a) => ({ artifacts: await api.list(runUrl(a) + '/artifacts', { name: a.name }, 'artifacts') })),
    read('download_workflow_artifact', 'Download a ZIP to the DSH host. The returned local file URI lasts until disconnect.', { ...short, artifact_id: id, file_name: opt(str) }, async (api, a) => {
        const { bytes } = await api.download(repository(a.repo_full_name) + '/actions/artifacts/' + a.artifact_id + '/zip');
        const file_name = a.file_name ?? 'artifact-' + a.artifact_id + '.zip';
        const file_uri = await api.downloads.save(bytes, file_name, 'application/zip', api.signal);
        const result = { artifact_id: a.artifact_id, file_uri, file_name, mime_type: 'application/zip' };
        return { ...result, structuredContent: result };
    }),
    read('download_user_content', 'Download an attached image or video with its issue, PR, comment or review permalink as source_url. Use fetch_file for repository files.', { url: str, source_url: opt(str) }, attachment),
    write('rerun_failed_workflow_run_jobs', 'Rerun only failed jobs and their dependents for a workflow run.', run, async (api, a) => {
        await api.json(runUrl(a) + '/rerun-failed-jobs', { method: 'POST' });
        return ok;
    }),
    write('rerun_workflow_job', 'Rerun a specific workflow job and its dependents.', job, async (api, a) => {
        await api.json(jobUrl(a) + '/rerun', { method: 'POST' });
        return ok;
    }),
];
