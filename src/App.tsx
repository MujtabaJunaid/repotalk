import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { AiChatInline } from '@tensorpass/aiconnect-react';
import { GitHubRepoTools, TOOL_LABELS, parseRepo } from './githubTools.ts';
import type { RepoRef } from './githubTools.ts';

const DEFAULT_REPO = 'tensorpass/aiconnect';
const EXAMPLES = ['tensorpass/aiconnect', 'MujtabaJunaid/Sentinel-d', 'langchain-ai/langgraph', 'vitejs/vite'];

function startingRepo(): RepoRef {
  const fromUrl = new URLSearchParams(window.location.search).get('repo');
  return (fromUrl && parseRepo(fromUrl)) || parseRepo(DEFAULT_REPO)!;
}

function systemFor(ref: RepoRef): string {
  const slug = `${ref.owner}/${ref.repo}`;
  return [
    `You help developers understand the public GitHub repository ${slug}.`,
    'Use the tools to look things up before you answer: start with repo_overview, then find_files or list_files to',
    'locate code, and read_file to read it. Never guess what a file says; read it.',
    'When you explain code, name the files and line numbers you read, such as `src/index.ts` lines 10 to 40,',
    `and link to them as https://github.com/${slug}/blob/HEAD/<path>#L<start>-L<end>.`,
    'Keep answers short and practical. Answer only about this repository and software questions around it.',
  ].join(' ');
}

export function App() {
  const [repo, setRepo] = useState<RepoRef>(startingRepo);
  const [draft, setDraft] = useState(`${repo.owner}/${repo.repo}`);
  const [problem, setProblem] = useState<string | null>(null);
  const slug = `${repo.owner}/${repo.repo}`;
  const tools = useMemo(() => new GitHubRepoTools(repo), [repo]);

  const open = (value: string) => {
    const next = parseRepo(value);
    if (!next) {
      setProblem('Enter a repository as owner/name or paste its GitHub address.');
      return;
    }
    setProblem(null);
    setDraft(`${next.owner}/${next.repo}`);
    setRepo(next);
    const url = new URL(window.location.href);
    url.searchParams.set('repo', `${next.owner}/${next.repo}`);
    window.history.replaceState(null, '', url);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    open(draft);
  };

  return (
    <div className="page">
      <header className="hero">
        <h1>RepoTalk</h1>
        <p className="lead">
          Ask questions about any public GitHub repository. The answers run on <strong>your own</strong> ChatGPT,
          Claude, Gemini or OpenRouter account through <a href="https://github.com/tensorpass/aiconnect">AI Connect</a>,
          so this site holds no API key and pays nothing per answer.
        </p>
        <form className="repo-form" onSubmit={submit}>
          <label htmlFor="repo">Repository</label>
          <input
            id="repo"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="owner/name or https://github.com/owner/name"
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit">Open</button>
        </form>
        {problem ? <p className="problem" role="alert">{problem}</p> : null}
        <p className="examples">
          Try:{' '}
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="chip" onClick={() => open(example)}>{example}</button>
          ))}
        </p>
      </header>

      <main className="chat">
        <p className="current">
          Talking about <a href={`https://github.com/${slug}`}>{slug}</a>
        </p>
        <AiChatInline
          key={slug}
          system={systemFor(repo)}
          tools={tools}
          title={`Ask about ${slug}`}
          intro="Ask how something works, where a feature lives, or how to get started."
          placeholder={`Ask about ${slug}`}
          suggestions={[
            'What does this repository do, in a few sentences?',
            'How is the code organised? Walk me through the main folders.',
            'How do I install it and run it locally?',
            'Where is the entry point, and what happens first?',
          ]}
          toolLabels={TOOL_LABELS}
          guards={{
            scope: `the GitHub repository ${slug} and software questions about it`,
            allowedLinkHosts: ['github.com', 'raw.githubusercontent.com', 'www.npmjs.com', 'npmjs.com'],
          }}
          credit
        />
      </main>

      <footer className="foot">
        <p>
          How it works: the page gives your AI four read only tools (repository overview, list files, find files, read
          a file) that call the public GitHub API from your browser. Your AI decides which to call, AI Connect runs the
          loop, and AI Wallet signs each request with your own account.
        </p>
        <p>
          Built by <a href="https://github.com/MujtabaJunaid">Mujtaba Junaid</a> ·{' '}
          <a href="https://github.com/MujtabaJunaid/repotalk">Source on GitHub</a>
        </p>
      </footer>
    </div>
  );
}
