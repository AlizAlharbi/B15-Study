# B15 AI relay

`worker.js` is a Cloudflare Worker. It stands between the study site and the AI service so that the AI key is
never inside the website. The site sends a question with the lecture slides it picked; the Worker checks the
student's account, counts the question against a daily limit, adds the fixed instructions, asks the AI and
passes the answer back as it is written.

AI services, in order:

1. **Google Gemini** (free tier), with the key from Google AI Studio.
2. **Cloudflare Workers AI** as the backup, used when Gemini is out of its daily allowance or fails.

Nothing a student writes is stored by the Worker: only a count per student per day.

## Set up (once, in the Cloudflare dashboard)

1. **Workers & Pages → Create → Worker**, name it `b15-ai`, deploy the sample, then **Edit code**, replace
   everything with the contents of `worker.js`, and **Deploy**.
2. **Storage & Databases → D1 → Create database**, name it `b15-ai`. No table is needed: the Worker makes it.
3. In the Worker: **Settings → Bindings → Add**
   - **D1 database**: variable name `DB`, database `b15-ai`.
   - **Workers AI**: variable name `AI`.
4. In the Worker: **Settings → Variables and Secrets → Add**
   - `GEMINI_API_KEY`, type **Secret**: the key from <https://aistudio.google.com/apikey>. Paste it here and
     nowhere else.
   - `ORIGINS`, type Text: the site's addresses, comma separated, no trailing slash, for example
     `https://alizalharbi.github.io,https://b15study.com`.
   - Optional, type Text: `PER_STUDENT` (questions per student per day, default 30), `PER_DAY` (questions for the
     whole class per day, default 1200), `GEMINI_MODEL` (default `gemini-3.8-flash`), `CF_MODEL`
     (default `@cf/google/gemma-4-26b-a4b-it`), `FB_PROJECT` (default `b15-study`).
5. Put the Worker's address in the private `site.json` as `"ai": { "url": "https://b15-ai.<account>.workers.dev" }`,
   run the build and publish. The **B15 AI** page appears in the menu once that address is set.

## Limits worth knowing

- Cloudflare Workers free plan: 100,000 requests a day. Workers AI free allowance: 10,000 neurons a day, which is
  why the backup reads at most about 40,000 characters of slides per question.
- Gemini's free allowance is set per Google project and shown in AI Studio. Google may use what is sent through
  the free tier to improve its products; the site tells students so.
- To change the AI model, change `GEMINI_MODEL` or `CF_MODEL`. No code change is needed.

## Checks

`build/tests/relay_test.mjs` (34 checks) and `build/tests/ai_e2e_test.py` (41 checks) run against a local copy of
this Worker with a stand-in AI. They live with the private build tools, not in this repository.
