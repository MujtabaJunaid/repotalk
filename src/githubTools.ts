// The tools the visitor's AI uses to read one public GitHub repository, run in the page.
// They call the public GitHub API and raw.githubusercontent.com straight from the browser, so the site needs
// no server and no key of its own: the model is the visitor's, through AI Connect, and the repository is public.

import type { ToolDefinition, ToolSource } from '@tensorpass/aiconnect';

export interface RepoRef {
  owner: string;
  repo: string;
}

interface TreeEntry {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  size?: number;
}

interface RepoInfo {
  fullName: string;
  description: string | null;
  defaultBranch: string;
  stars: number;
  forks: number;
  language: string | null;
  topics: string[];
  license: string | null;
  homepage: string | null;
  pushedAt: string;
}

const API = 'https://api.github.com';
const RAW = 'https://raw.githubusercontent.com';
const MAX_FILE_CHARS = 30_000;
const MAX_README_CHARS = 12_000;
const MAX_LISTED = 300;
const MAX_FOUND = 60;

// Reads "owner/repo" or a GitHub address such as https://github.com/owner/repo/tree/main/src.
export function parseRepo(input: string): RepoRef | null {
  const text = input.trim().replace(/\.git$/, '');
  const match = text.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[/?#].*)?$/);
  if (!match) {
    return null;
  }
  return { owner: match[1], repo: match[2] };
}

class GitHubError extends Error {}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal });
  if (response.status === 404) {
    throw new GitHubError('Not found on GitHub. The repository may be private or the path may be wrong.');
  }
  if (response.status === 403 || response.status === 429) {
    throw new GitHubError('GitHub is rate limiting this browser for now (60 requests an hour without sign in). Try again later.');
  }
  if (!response.ok) {
    throw new GitHubError(`GitHub answered ${response.status}.`);
  }
  return response.json() as Promise<T>;
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n\n[cut at ${max} characters of ${text.length}]` : text;
}

const noArgs = { type: 'object', properties: {}, additionalProperties: false };

export const TOOL_LABELS: Record<string, string> = {
  repo_overview: 'Reading the repository',
  list_files: 'Listing files',
  find_files: 'Finding files',
  read_file: 'Reading a file',
};

export class GitHubRepoTools implements ToolSource {
  private info?: Promise<RepoInfo>;
  private tree?: Promise<{ entries: TreeEntry[]; truncated: boolean }>;
  readonly ref: RepoRef;

  constructor(ref: RepoRef) {
    this.ref = ref;
  }

  private get slug(): string {
    return `${this.ref.owner}/${this.ref.repo}`;
  }

  private repoInfo(signal?: AbortSignal): Promise<RepoInfo> {
    this.info ??= getJson<Record<string, unknown>>(`${API}/repos/${this.slug}`, signal).then((data) => ({
      fullName: String(data.full_name),
      description: (data.description as string | null) ?? null,
      defaultBranch: String(data.default_branch),
      stars: Number(data.stargazers_count),
      forks: Number(data.forks_count),
      language: (data.language as string | null) ?? null,
      topics: Array.isArray(data.topics) ? (data.topics as string[]) : [],
      license: ((data.license as { spdx_id?: string } | null)?.spdx_id) ?? null,
      homepage: (data.homepage as string | null) || null,
      pushedAt: String(data.pushed_at),
    }));
    this.info.catch(() => { this.info = undefined; });
    return this.info;
  }

  private fileTree(signal?: AbortSignal): Promise<{ entries: TreeEntry[]; truncated: boolean }> {
    this.tree ??= getJson<{ tree: TreeEntry[]; truncated: boolean }>(
      `${API}/repos/${this.slug}/git/trees/HEAD?recursive=1`, signal,
    ).then((data) => ({ entries: data.tree.filter((entry) => entry.type !== 'commit'), truncated: data.truncated }));
    this.tree.catch(() => { this.tree = undefined; });
    return this.tree;
  }

  async listTools(): Promise<ToolDefinition[]> {
    return [
      {
        name: 'repo_overview',
        title: 'Repository overview',
        description: `What ${this.slug} is: its description, language, stars, licence, topics and README. Call it first.`,
        annotations: { readOnlyHint: true, openWorldHint: true },
        inputSchema: noArgs,
      },
      {
        name: 'list_files',
        title: 'List files',
        description: 'The files and folders under a folder of the repository, with sizes. Leave path empty for the top level.',
        annotations: { readOnlyHint: true, openWorldHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'A folder path such as "src" or "packages/core/src". Empty for the top level.' },
            recursive: { type: 'boolean', description: 'Also list everything inside subfolders. Defaults to false.' },
          },
          additionalProperties: false,
        },
      },
      {
        name: 'find_files',
        title: 'Find files',
        description: 'Files whose path contains every word of the query, such as "auth middleware" or "test config".',
        annotations: { readOnlyHint: true, openWorldHint: true },
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string', description: 'Words to look for in file paths.' } },
          required: ['query'],
          additionalProperties: false,
        },
      },
      {
        name: 'read_file',
        title: 'Read a file',
        description: 'The text of a file, with line numbers. Give start_line and end_line to read part of a long file.',
        annotations: { readOnlyHint: true, openWorldHint: true },
        inputSchema: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'The file path, such as "README.md" or "src/index.ts".' },
            start_line: { type: 'integer', minimum: 1 },
            end_line: { type: 'integer', minimum: 1 },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    ];
  }

  async callTool(name: string, args: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<string> {
    const signal = options?.signal;
    try {
      switch (name) {
        case 'repo_overview':
          return await this.overview(signal);
        case 'list_files':
          return await this.list(String(args.path ?? ''), args.recursive === true, signal);
        case 'find_files':
          return await this.find(String(args.query ?? ''), signal);
        case 'read_file':
          return await this.read(String(args.path ?? ''), args.start_line, args.end_line, signal);
        default:
          return `There is no tool named ${name}.`;
      }
    } catch (error) {
      if (error instanceof GitHubError) {
        return error.message;
      }
      throw error;
    }
  }

  // The README comes from raw.githubusercontent.com, which GitHub does not count against the API limit, so the
  // overview still has it when the API is rate limiting this browser.
  private async readme(signal?: AbortSignal): Promise<string> {
    for (const name of ['README.md', 'readme.md', 'README.rst', 'README', 'Readme.md', 'README.markdown']) {
      const response = await fetch(`${RAW}/${this.slug}/HEAD/${name}`, { signal });
      if (response.ok) {
        return clip(await response.text(), MAX_README_CHARS);
      }
    }
    return '(no README found at the top of the repository)';
  }

  private async overview(signal?: AbortSignal): Promise<string> {
    const readme = await this.readme(signal);
    let details: string[];
    try {
      const info = await this.repoInfo(signal);
      details = [
        `Repository: ${info.fullName} (https://github.com/${info.fullName})`,
        `Description: ${info.description ?? 'none'}`,
        `Main language: ${info.language ?? 'unknown'}`,
        `Stars: ${info.stars}, forks: ${info.forks}`,
        `Licence: ${info.license ?? 'none given'}`,
        `Topics: ${info.topics.join(', ') || 'none'}`,
        `Homepage: ${info.homepage ?? 'none'}`,
        `Default branch: ${info.defaultBranch}, last push ${info.pushedAt}`,
      ];
    } catch (error) {
      if (!(error instanceof GitHubError)) {
        throw error;
      }
      details = [`Repository: ${this.slug} (https://github.com/${this.slug})`, `Details unavailable: ${error.message}`];
    }
    return [...details, '', 'README:', readme].join('\n');
  }

  private async list(path: string, recursive: boolean, signal?: AbortSignal): Promise<string> {
    const folder = path.replace(/^\/+|\/+$/g, '');
    const { entries, truncated } = await this.fileTree(signal);
    const prefix = folder ? `${folder}/` : '';
    const inside = entries.filter((entry) => entry.path.startsWith(prefix) && entry.path !== folder);
    const shown = recursive ? inside : inside.filter((entry) => !entry.path.slice(prefix.length).includes('/'));
    if (shown.length === 0) {
      return folder ? `No folder named "${folder}", or it is empty.` : 'The repository is empty.';
    }
    const lines = shown.slice(0, MAX_LISTED).map((entry) => (
      entry.type === 'tree' ? `${entry.path}/` : `${entry.path} (${entry.size ?? 0} bytes)`
    ));
    if (shown.length > MAX_LISTED) {
      lines.push(`... and ${shown.length - MAX_LISTED} more. List a subfolder to see them.`);
    }
    if (truncated) {
      lines.push('(GitHub cut the file list of this very large repository short.)');
    }
    return lines.join('\n');
  }

  private async find(query: string, signal?: AbortSignal): Promise<string> {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      return 'Give at least one word to look for.';
    }
    const { entries } = await this.fileTree(signal);
    const found = entries.filter((entry) => entry.type === 'blob' && words.every((word) => entry.path.toLowerCase().includes(word)));
    if (found.length === 0) {
      return `No file path contains ${words.map((word) => `"${word}"`).join(' and ')}.`;
    }
    const lines = found.slice(0, MAX_FOUND).map((entry) => `${entry.path} (${entry.size ?? 0} bytes)`);
    if (found.length > MAX_FOUND) {
      lines.push(`... and ${found.length - MAX_FOUND} more. Add a word to narrow it down.`);
    }
    return lines.join('\n');
  }

  private async read(path: string, start: unknown, end: unknown, signal?: AbortSignal): Promise<string> {
    const file = path.replace(/^\/+/, '');
    if (!file) {
      return 'Give the path of a file.';
    }
    const url = `${RAW}/${this.slug}/HEAD/${file.split('/').map(encodeURIComponent).join('/')}`;
    const response = await fetch(url, { signal });
    if (response.status === 404) {
      return `No file at "${file}". Use find_files or list_files to get the exact path.`;
    }
    if (!response.ok) {
      return `GitHub answered ${response.status} for "${file}".`;
    }
    const type = response.headers.get('content-type') ?? '';
    if (/^(image|audio|video)\/|application\/(octet-stream|zip|pdf)/.test(type)) {
      return `"${file}" is a binary file (${type}), so it has no text to read.`;
    }
    const lines = (await response.text()).split('\n');
    const from = Math.max(1, Number.isInteger(start) ? Number(start) : 1);
    const to = Math.min(lines.length, Number.isInteger(end) ? Number(end) : lines.length);
    const numbered = lines.slice(from - 1, to).map((line, index) => `${from + index}| ${line}`).join('\n');
    const header = `${file}, lines ${from} to ${to} of ${lines.length}:\n`;
    return clip(header + numbered, MAX_FILE_CHARS);
  }
}
