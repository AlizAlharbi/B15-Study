# B15 Study

Study website for KSAU-HS College of Medicine Batch 15 (B15/11). Every question, image and file in
`content/` is encrypted. A student gets in once with a personal one-time code, makes an account
(badge number + password), and from then on logs in on any device.

Made with ♥ by A A.

## How it works

- Plain static site (HTML, CSS, ES modules). No build step for the app, no tracking.
- `tools/build.mjs` encrypts the plaintext study content (kept **outside** this repo) into
  `content/`: gzip, then AES-256-GCM with a random content key. That key is in this repository in
  no form at all.
- Personal codes live in a Firestore database (`js/access.js` explains the layout). A code's record
  holds the content key wrapped by the code; using it and creating the student's account happen in
  one commit, so a code makes exactly one account. The database rules enforce this, not the page.
- The account's address and key come from badge number + password (PBKDF2-SHA256, 600,000 rounds).
  The student's progress is encrypted on the device before it is stored, and follows them to their
  other devices (`js/sync.js`).
- `owner.html` is the owner's page: make codes, see which are used, cancel a student, reset a
  forgotten password. It needs the owner's sign-in; the rules check it.
- A second, free content key opens a small set of free files (lecture and slide files). It is
  wrapped by the free code in `content/key.json`.

## Layout

```
index.html, css/, js/         the app (js/views/* = one module per page)
owner.html, js/owner.js       the owner's page (codes and students)
vendor/                       three.js 0.170 (MIT) and fonts (OFL)
content/                      encrypted output of tools/build.mjs (safe to publish)
tools/build.mjs               the encrypting build
tools/push-key.mjs            stores the content key for the owner page (after a key change)
sw.js, manifest.webmanifest   offline support / install to home screen
```

## Source folder (never commit it)

```
source/
  site.json                       blocks list, announcements, database project, free categories
  .secret/dek.b64                 content key (keep it: losing it means re-encrypting everything)
  .secret/dek-free.b64            content key of the free files
  .secret/free-code.txt           the free code
  .secret/boot-token.txt          lets tools/push-key.mjs store the content key in the database
  <block>/block.json              block facts, schedule events, lectures, grading table
  <block>/questions.json          bank questions (id, lec, stem, ch, key, why, papers, n, flags)
  <block>/notes.json ospe_labs.json past.json osce.json atlas.json
  <block>/img/*.webp              images referenced by name
  <block>/files/NN_Category/*     files for the Files page
```

## Common jobs

- **Publish a file:** copy it into `source/<block>/files/<NN_Category>/`, run the build, commit
  `content/`, push.
- **New block:** add it to `source/site.json` (`id, code, name, short, color, start, end`) and
  create `source/<id>/` with the same files as `msk/`. The block selector picks it up.
- **New content key** (if the content leaked): delete `.secret/dek.b64`, build, push, run
  `tools/push-key.mjs`, then press "Give everyone the new key" on the owner page. Students stay logged in.
- **Build:** `node tools/build.mjs --source /path/to/source` (Node 20+). Then commit and push;
  GitHub Pages serves `main` from the root.
- **Auto update:** the build also writes `appV` (a hash of the app's own files) beside `indexV` (content) in
  `content/key.json`. Open tabs compare both with what they loaded and update themselves (`js/updater.js`),
  so run the build before every push, also when only code changed.

Local test: `python3 -m http.server` in this folder, open http://localhost:8000.
