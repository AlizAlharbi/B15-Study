# B15 AI relay

`worker.js` is a Cloudflare Worker. It stands between the study site and the AI services so that no AI key is
ever inside the website. The site sends a question with the pieces of the site it picked (slides, past questions,
notes, dates); the Worker checks the student's account, counts the question against a daily limit, adds the fixed
instructions, asks an AI service and passes the answer back as it is written.

## The chain of AI services

Each service is used only if its key is set. They are tried in the order of `ORDER`. When one is out of its free
allowance or fails, the next one answers, and the one that failed is left alone for a few minutes.

| Name in `ORDER` | Secret to add | Where the key comes from | Model setting (optional) |
|---|---|---|---|
| `openrouter` | `OPENROUTER_API_KEY` | <https://openrouter.ai/keys> | `OPENROUTER_MODEL`: one model, or several with commas (the others stand in when the first is busy). Default: three free models |
| `gemini` | `GEMINI_API_KEY` | <https://aistudio.google.com/apikey> | `GEMINI_MODEL`: one model, or several with commas. Google keeps a separate free allowance for each, so the next takes over when the first is used up. Default: the newest Flash, then Flash-Lite |
| `groq` | `GROQ_API_KEY` | <https://console.groq.com/keys> | `GROQ_MODEL` |
| `cerebras` | `CEREBRAS_API_KEY` | <https://cloud.cerebras.ai> | `CEREBRAS_MODEL` |
| `mistral` | `MISTRAL_API_KEY` | <https://console.mistral.ai> | `MISTRAL_MODEL` |
| `nvidia` | `NVIDIA_API_KEY` | <https://build.nvidia.com> | `NVIDIA_MODEL` |
| `extra` | `EXTRA_API_KEY` | any other service that speaks the OpenAI chat format | needs `EXTRA_BASE` (its address ending in `/v1`) and `EXTRA_MODEL` |
| `cf` | none: the **Workers AI** binding `AI` | Cloudflare's own free AI, the last resort | `CF_MODEL` |

Default `ORDER`: `gemini,openrouter,mistral,groq,nvidia,cerebras,extra,cf`: the services that answer best come first, and the small quick ones stand in when those are used up.

Use one normal account per service, and read each service's terms for its free plan before adding it. A key is
pasted into the Worker's settings as a **Secret** and nowhere else: never in the site, the repository or a chat.

If a service drops the default model name, the Worker picks one from that service's own list. To choose a model
yourself, set its `..._MODEL`. No code change is needed.

Nothing a student writes is stored by the Worker: only a count per student per day.

## Set up (once, in the Cloudflare dashboard)

1. **Workers & Pages → Create → Worker**, name it `b15-ai`, deploy the sample, then **Edit code**, replace
   everything with the contents of `worker.js`, and **Deploy**.
2. **Storage & Databases → D1 → Create database**, name it `b15-ai`. No table is needed: the Worker makes it.
3. In the Worker: **Settings → Bindings → Add**
   - **D1 database**: variable name `DB`, database `b15-ai`.
   - **Workers AI**: variable name `AI`.
4. In the Worker: **Settings → Variables and Secrets → Add**
   - One **Secret** for each AI service you use, named as in the table above.
   - `ORIGINS`, type Text: the site's addresses, comma separated, no trailing slash, for example
     `https://alizalharbi.github.io,https://b15study.com`.
   - Optional, type Text: `ORDER`, `PER_STUDENT` (questions per student per day, default 100), `PER_DAY`
     (questions for the whole class per day, default 3000), the `..._MODEL` settings, `FB_PROJECT`
     (default `b15-study`).
5. Put the Worker's address in the private `site.json` as `"ai": { "url": "https://b15-ai.<account>.workers.dev" }`,
   run the build and publish.

## Limits worth knowing

- Cloudflare Workers free plan: 100,000 requests a day. Workers AI free allowance: 10,000 neurons a day, which is
  why the backup reads at most about 40,000 characters of sources per question.
- OpenRouter free models: 20 questions a minute and 50 a day per account, or 1,000 a day once the account has
  bought 10 dollars of credit (free models do not spend it). `openrouter/free` lets OpenRouter pick a free model at
  random; named models (ending in `:free`) are steadier, which is why the default names three.
- Gemini's free allowance is set per Google project and shown in AI Studio.
- Groq and Cerebras are fast but their free plans allow only a few thousand tokens a minute, so they are given
  16,000 to 24,000 characters of sources per question and shorter answers.
- Mistral's free plan allows one request a second and about a billion tokens a month, which makes it the service
  that carries a busy day.
- A service that has not written the first word of its answer within 20 seconds (Text `FIRST_S` changes that) is skipped for that question and left alone for 10 minutes, so one slow model does not keep students waiting. Which services are resting is kept in the database too (rows of `used` with day `rest`), so a restarted Worker remembers. Each answer says which
  service and model wrote it (`x-ai`, `x-ai-model`) and which were tried first (`x-ai-tried`).
- Free AI services may keep what is sent or use it to improve their products; the site tells students so.

## Checks

`build/tests/relay_test.mjs`, `build/tests/ai_e2e_test.py`, `build/tests/ai2_e2e_test.py` and
`build/tests/or_e2e_test.py` run against a local copy of this Worker with stand-in AI services. They live with the
private build tools, not in this repository.
