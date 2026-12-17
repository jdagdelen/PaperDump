# PaperDump

A local-first Electron research library. PDFs and a SQLite index are stored in the app's user-data directory. The app remains usable offline.

## Development

Use Node.js 24 or later.

```sh
npm install
npm run dev
```

`npm run build` checks TypeScript and builds the renderer. `npm test` runs the storage, authentication, extraction, and queue tests. Restart `npm run dev` after changing desktop main/preload modules; renderer changes update live.

## Automatic metadata

Choose **Connect ChatGPT**, then **Continue with ChatGPT**. The app uses OpenAI's documented dynamic registration flow for local apps, with PKCE, state, nonce and signed ID-token validation. It never reads another app's credentials. Account tokens are encrypted with Electron safeStorage, written atomically with owner-only permissions, and never exposed to the renderer or included in R2 sync.

Imported PDFs are copied and SHA-256 verified before they enter a persistent extraction queue. Existing unfinished imports are picked up automatically after sign-in. PDFs are sent directly to the OpenAI Responses API using the signed-in account's model catalog, `store: false`, `stream: true`, and a strict JSON schema. A first pass over the first two pages publishes core metadata before the bibliography finishes. Astra uses low reasoning effort for extraction. Large documents are split into overlapping page ranges. Embedded hyperlink targets are included as source data. Metadata checkpoints are reused after interrupted bibliography work. Only completed, validated responses replace metadata. The app extracts authors and their affiliations, title, year, DOI, abstract, bibliography, project/repository links, and evidence quotes with page numbers. Absent facts remain absent; model extraction can still contain errors.

No API key is required for this connection. OpenAI extraction needs internet access and is subject to the selected account's plan availability and limits. Offline imports remain local and retry with backoff. Authentication failures wait for reconnection. Oversized or unreadable documents show an extraction error. There is no manual metadata-entry workflow.

For recognized preprints, PaperDump sends the title to Crossref and Semantic Scholar after extraction and checks arXiv when it has an arXiv ID. It repeats the check weekly while the app is running. The inspector keeps the imported PDF’s metadata and shows a separate **Published version** for a matching Crossref journal or proceedings record. Matching uses title similarity, author overlap and year proximity. Major title changes or multiple matching DOIs can leave the publication unresolved. The original PDF stays in place.

## Citation abstracts

Hovering briefly over a citation starts a lookup. Click to read the abstract. PaperDump checks saved results and local papers first. For papers with an arXiv ID or DOI, it can request the bibliography from Semantic Scholar once and reuse matching abstracts for an hour. It saves successful previews in the local library for offline reading.

Online lookup sends paper identifiers or citation titles to Semantic Scholar, OpenAlex, Crossref, Europe PMC, PubMed, arXiv and OpenReview as applicable. It can also follow DOI links and check supported scholarly landing pages. A preview left open retries a temporary failure once. A missing result means the checked sources did not yield a matching abstract.

## Storage

On macOS, data lives under `~/Library/Application Support/PaperDump/`:

- `library/library.sqlite`: metadata and extraction queue state
- `library/papers/<sha256>/document.pdf`: verified local PDF copies
- `openai/accounts.enc`: encrypted account registrations and credentials

Imports leave source PDFs in place. This is an active prototype: folder watching, citation-agent actions, project-page archives, and Cloudflare R2 sync are not yet connected to the desktop interface. The network/archive/sync modules are groundwork, not completed user features.

## OpenAI documentation

- [ChatGPT plan usage for local apps](https://developers.openai.com/siwc/token-sharing-open-source)
- [Registration and sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [Accounts and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
- [Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [PDF inputs](https://developers.openai.com/api/docs/guides/file-inputs)

