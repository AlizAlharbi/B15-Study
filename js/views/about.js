import * as D from '../data.js';
import { html, mount, icon } from '../ui.js';

export async function render(el) {
  const b = await D.data('block');
  const qs = (await D.data('questions')) || [];
  const files = D.files();
  mount(el, html`
    <section class="hero"><h1>B15 Study</h1><p>A study home for KSAU-HS College of Medicine Batch 15 (B15/11): every block’s schedule, lectures, past questions, practicals and tools in one place, on any iPad, phone or laptop.</p>
      <p style="font-size:1.15rem;margin-top:14px">Made with <span class="heart" aria-label="love">♥</span> by <b>A A</b></p></section>
    <div class="grid section">
      <section class="card"><h2 style="margin-top:0">What’s inside</h2><ul>
        <li>${qs.length} past questions with answers and the reason, grouped by lecture and ranked by how often they came</li>
        <li>Exam simulator timed like the real thing (2 minutes per MCQ, 2 per OSPE station, 5 per OSCE station)</li>
        <li>OSPE anatomy stations, lab model atlas, OSPE slides gallery, CRE papers and an animated OSCE trainer</li>
        <li>Flashcards with spaced repetition, doctor’s notes, grade calculator and schedule</li>
        <li>${files.length} downloadable study files</li></ul></section>
      <section class="card"><h2 style="margin-top:0">Where the answers come from</h2>
        <p>In this order: <b>1)</b> the lecture slides, <b>2)</b> the references the lecture and block book name (${b?.block.code || ''}: Gray’s, Moore, Robbins, Ganong, Katzung and others), <b>3)</b> other fully authoritative sources only.</p>
        <p class="small muted">When the bank’s printed key disagrees with the slides, the site says so (⚠ Bank key corrected) and explains why. Choices the bank never printed are marked ◆. Disputed items are marked ⚑. Grades and exam rules follow the block book.</p></section>
      <section class="card"><h2 style="margin-top:0">Found a mistake?</h2>
        <p>Every question has a <b>Report a mistake</b> button under it. It writes a message with the question number, your correction and your proof, ready to send to the site owner. Fixes go live for everyone.</p></section>
      <section class="card"><h2 style="margin-top:0">Built for everyone</h2>
        <p>Easy-read font, large text, high contrast, reduced motion, dark mode, full keyboard and screen-reader support. Set them in <a href="#/settings">Settings</a>.</p></section>
    </div>
    <section class="section card"><h2 style="margin-top:0">Credits</h2>
      <p class="small">Past questions and OSPE/CRE papers were collected by students of earlier batches. Lab model photos from the MSK anatomy lab. 3D view uses three.js (MIT). Icons drawn in the style of, and partly taken from, Lucide (ISC licence, vendor/lucide.LICENSE). Fonts: Inter, Atkinson Hyperlegible, Fraunces and IBM Plex Sans Arabic, under the SIL Open Font License 1.1 (vendor/fonts/OFL.txt). The exam simulator’s “Exam hall” look is our own drawing of a typical computer-based exam screen; it uses no exam company’s name, logo, code or pictures and is not linked to any of them. A student’s own Claude key is used through Anthropic’s SDK (its licence is in vendor/anthropic.LICENSE). The bones in the 3D models, and the bones, muscles and vessels in the virtual dissection: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International; the meshes were cut to size and simplified for the web. In the lab models in 3D, the virtual dissection and the knee model, the muscles, joint capsules, ligaments and menisci that scan lacks: Z-Anatomy, the libre 3D atlas of anatomy (<a href="https://www.z-anatomy.com" target="_blank" rel="noopener">z-anatomy.com</a>), licensed under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>, itself built on BodyParts3D; its parts were fitted onto the scan, cut and simplified, and the 3D files that hold them (vendor/spec, vendor/body and the knee model in vendor/bones) and the atlas plates made from them are shared under the same licence. Fonts: Inter, Atkinson Hyperlegible (Braille Institute) and IBM Plex Sans Arabic (SIL OFL).</p>
      <p class="small muted">Not an official KSAU-HS website. Content version ${new Date(D.built()).toLocaleDateString('en-GB', { dateStyle: 'medium' })}.</p></section>
    <p style="text-align:center;margin-top:24px">${icon('heart')}<br>Made with <span class="heart" aria-label="love">♥</span> by A A</p>`);
}
