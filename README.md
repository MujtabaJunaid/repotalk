# RepoTalk

Chat with any public GitHub repository, on **your own** AI account.

RepoTalk is a small static site built on [AI Connect](https://github.com/tensorpass/aiconnect), the open source SDK from TensorPass. The answers run on the visitor's own ChatGPT, Claude, Gemini, Grok or OpenRouter account through [AI Wallet](https://tensorpass.app/wallet), so the site holds no provider key, has no backend, and pays nothing per answer.

**Live:** https://mujtabajunaid.github.io/repotalk/

## How it works

1. You pick a repository, such as `tensorpass/aiconnect`.
2. The page hands your AI four read only tools, written as an AI Connect `ToolSource` that runs in the browser:
   * `repo_overview`: description, language, stars, licence, topics and the README
   * `list_files`: the files and folders under a folder
   * `find_files`: files whose path contains every word of a query
   * `read_file`: a file with line numbers, or a range of its lines
3. The tools call the public GitHub API and `raw.githubusercontent.com` straight from your browser.
4. `AiChatInline` from `@tensorpass/aiconnect-react` runs the conversation loop: your model decides which tool to call, the SDK runs it and sends the result back, until the model answers. AI Connect's guards check every question and answer, and links are limited to GitHub and npm.

There is no server: the whole app is static files on GitHub Pages.

## Run it locally

```bash
npm install
npm run dev
```

You need AI Wallet in your browser ([Chrome Web Store](https://chromewebstore.google.com/detail/ai-wallet/gkmgamdkmlidbjfmheeghkcjdofdafge), [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/ai-wallet/)) with one AI account connected, or you can sign in with OpenRouter from the chat.

Open a repository straight from a link with `?repo=owner/name`, for example `https://mujtabajunaid.github.io/repotalk/?repo=vitejs/vite`.

## Limits

Without signing in, GitHub allows 60 API requests an hour from one browser. Reading files goes through `raw.githubusercontent.com`, which does not count against that limit.

## Stack

React 19, Vite, TypeScript, `@tensorpass/aiconnect` and `@tensorpass/aiconnect-react`.

## Licence

MIT
