import { html, mount, icon } from '../ui.js';

export async function render(el) {
  mount(el, html`
    <h1>Privacy & security</h1>
    <p class="muted">Short version: the content is locked and opens only for students with an account, your study data is encrypted with your own password before it leaves your device, and nothing tracks you.</p>
    <div class="grid section">
      <section class="card"><h2 style="margin-top:0">${icon('lock')} Students only</h2>
        <p>Every file, question and image on the server is encrypted (AES-256-GCM). Without a student account it is unreadable noise, even to someone who copies the whole site.</p>
        <p class="small muted">A personal code works once and makes one account. Your password is turned into a key on your device (PBKDF2, 600,000 rounds) and is never sent anywhere. Wrong guesses slow down after 5 tries. The pages are also hidden from search engines.</p></section>
      <section class="card"><h2 style="margin-top:0">${icon('shield')} Your data is yours</h2>
        <p>Progress, doctor's notes, flashcards, grades and results are saved in this browser on this device, and an encrypted copy is kept in <a href="#/sync">your account</a> so your other devices can fetch it.</p>
        <p class="small muted">Results are shared only when you press Share, and only as the text or image you see. Back up or move your data from <a href="#/settings">Settings</a>.</p></section>
      <section class="card"><h2 style="margin-top:0">${icon('refresh')} Your account</h2>
        <p>Your study data is encrypted on your device with a key made from your badge number and password, and only that unreadable copy is stored (Google Cloud database, Dammam).</p>
        <p class="small muted">The site owner can see the name and badge number on your account, when it last synced and on how many devices it is used, and can cancel it. Nobody but you can read your answers, notes or grades. Choose a password you use nowhere else: it cannot be shown or sent to you later.</p></section>
      <section class="card"><h2 style="margin-top:0">${icon('eye')} No tracking</h2>
        <p>No analytics, no ads, no cookies, no fonts or scripts from other sites. The site only talks to its own address, to the account database and, when you ask B15 AI something, to the AI service (the class’s, or the company of your own AI key if you added one).</p>
        <p><b>B15 AI.</b> A question you ask B15 AI is sent with the pieces of the site it needs (slide text, past questions, notes, summary pages, dates) to one AI service, whichever has free room at that moment (OpenRouter, Google Gemini, Groq, Cerebras, Mistral, NVIDIA or Cloudflare Workers AI). Your name, badge number, password, progress, answers and your own notes are not sent, and the chat is not saved. Free AI services may keep what is sent or use it to improve their products, so do not type personal details there. If you connect your own OpenRouter account or add your own AI key (Gemini, ChatGPT or Claude), your questions go straight from this device to that company under your own account (OpenRouter passes them to the company that runs the model you chose, and some free models may keep what is sent); the key stays on this device only, is never saved to your account or a backup, and is removed when you log out.</p>
        <p class="small muted">A strict Content Security Policy blocks outside scripts, and links do not send the site address to other sites.</p></section>
      <section class="card"><h2 style="margin-top:0">${icon('users')} The batch features</h2>
        <p>Some features are shared with the batch: the “% right” under each question, polls, the live quiz, live challenges, the Doctor’s notes board, suggested questions, mistake reports and a daily count of students who opened the site.</p>
        <p class="small muted">A live challenge is sent to a scrambled form of your friend’s badge number; only someone who types that badge number can find it, and it holds only your name and the game number. Notes on the Doctor’s notes board show the name you type and are locked so that only students can read them; you can remove your own.</p>
        <p class="small muted">They carry an anonymous mark made from your account, not your name or badge number. The “% right” counts only your first answer, right or wrong; turn it off in <a href="#/settings">Settings</a>. Votes are secret. In the live quiz, the name you type is shown to the room. Suggested questions show your name only if you type it and the owner approves the question.</p></section>
      <section class="card"><h2 style="margin-top:0">${icon('info')} Shared devices</h2>
        <p>On a shared or university computer, press Log out when you finish and tick “Also remove my saved work from this device”.</p>
        <p class="small muted">Your account is for you only. An account that is shared can be cancelled.</p></section>
    </div>
    <div class="note warn section"><b>Please keep it in the batch.</b> Don’t share your account, files or screenshots outside B15.</div>`);
}
