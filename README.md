# Email Reply Drafter

An AI agent that drafts replies for your Gmail using an open model via Hugging Face.

## Setup

1. **Install dependencies:**

```bash
npm install
```

2. **Configure environment variables:**

Copy `.env.example` to `.env` and set:

```
LLM_PROVIDER=hf
HUGGINGFACE_API_KEY=your_hf_token_here
HF_MODEL=allura-forge/Llama-3.3-8B-Instruct
AUTO_SEND=false
CREATE_DRAFT=true
```

3. **Add Google OAuth credentials:**

- Go to [Google Cloud Console](https://console.cloud.google.com/)
- Create a project (or use existing)
- Enable the Gmail API
- Create OAuth 2.0 credentials (Desktop app)
- Download the JSON and save as `credentials.json` in the project root

## Usage

### Gmail Integration (recommended)

Fetch unread emails, draft replies, and optionally send:

```bash
node src/worker.js
```

On first run, this will open a browser for OAuth consent. Paste the code when prompted.

- **Preview mode (default):** Drafts are printed but not sent.
- **Create Drafts in Gmail UI:** Set `CREATE_DRAFT=true` in `.env` to create drafts (they appear in Gmail → Drafts).
- **Auto-send mode:** Set `AUTO_SEND=true` in `.env` to send replies automatically.

### Switching Gmail accounts

OAuth uses the account you approve in the browser. If it keeps using the “wrong” account, do one of these:

- Delete `token.json` and run again, or
- Set `FORCE_REAUTH=true` in `.env` and run `node src/worker.js` (then pick the desired account in the browser).

### CLI (local files)

Draft a reply from a raw email file:

```bash
node src/index.js --file sample-email.txt --tone friendly
```

Or pipe an email on stdin:

```bash
cat sample-email.txt | node src/index.js --tone formal
```

## Files

- `src/huggingfaceClient.js` — Hugging Face router client
- `src/llmClient.js` — LLM wrapper (Hugging Face)
- `src/gmailClient.js` — Gmail OAuth2 client (list, get, send)
- `src/emailParser.js` — Naive email header/body parser
- `src/drafter.js` — Builds prompt and requests a draft
- `src/worker.js` — Fetches Gmail, drafts replies, optionally sends
- `src/index.js` — CLI entrypoint for local files
