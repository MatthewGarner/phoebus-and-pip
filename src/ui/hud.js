import { emblem } from './illustrations.js';
import { Dialogue } from './dialogue.js';
import { chapter, endCard as springEndCard } from '../story/spring.js';
import { Toasts, pawSvg } from './overlays.js';

export function createUI(parent, { debug }) {
  let endCardText = springEndCard;
  const top = document.createElement('div');
  top.className = 'hud-top';
  const pill = document.createElement('div');
  pill.className = 'pill';
  const setHeading = (season, title) => {
    pill.innerHTML = emblem(season) + '<span class="season"></span><span class="chapter"></span>';
    pill.querySelector('.season').textContent = season;
    pill.querySelector('.chapter').textContent = title;
  };
  setHeading(chapter.season, chapter.title);
  const hint = document.createElement('button');
  hint.type = 'button';
  hint.disabled = true;
  hint.className = 'hint';
  top.append(pill, hint);
  parent.appendChild(top);

  let dbg = null;
  if (debug) {
    dbg = document.createElement('div');
    dbg.className = 'debug';
    parent.appendChild(dbg);
  }

  const dialogue = new Dialogue(parent);
  const toasts = new Toasts(parent);

  // the Register button: top right, clear of the hint pill and the toasts
  const bookBtn = document.createElement('button');
  bookBtn.type = 'button';
  bookBtn.className = 'book-btn';
  bookBtn.setAttribute('aria-label', 'Open the Register');
  bookBtn.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M5 4.5h10.5a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5z" fill="none" stroke-width="1.9" stroke-linejoin="round"/>' +
    '<path d="M18 19.5H7.5A2.5 2.5 0 0 0 5 22" fill="none" stroke-width="1.9" stroke-linecap="round"/><ellipse cx="11.6" cy="12.3" rx="2.1" ry="1.8" stroke="none"/>' +
    '<circle cx="8.8" cy="9.5" r="0.95" stroke="none"/><circle cx="11" cy="8" r="0.95" stroke="none"/><circle cx="13.4" cy="8" r="0.95" stroke="none"/><circle cx="15.2" cy="9.5" r="0.95" stroke="none"/></svg>' +
    '<span class="badge"></span>';
  parent.appendChild(bookBtn);
  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'mute-btn';
  muteBtn.setAttribute('aria-label', 'Sound on or off');
  muteBtn.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill-opacity="0.9"/><path class="waves" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke-width="1.8" stroke-linecap="round"/><path class="slash" d="M4 4l16 16" fill="none" stroke-width="2.2" stroke-linecap="round"/></svg>';
  parent.appendChild(muteBtn);

  // "back to Phoebus": bottom centre, only while the view is panned away from him and he is off the screen
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'back-btn';
  backBtn.setAttribute('aria-label', 'Back to Phoebus');
  backBtn.innerHTML = pawSvg(true).replace('class="paw on"', 'class="paw-ico"');
  parent.appendChild(backBtn);

  // the one-time hint about looking around (bottom of the screen, clear of the top HUD, the hint pill and the toasts)
  const lookHint = document.createElement('div');
  lookHint.className = 'look-hint';
  lookHint.textContent = 'Drag to look around \u00b7 pinch to zoom';
  parent.appendChild(lookHint);

  // very quiet edge markers: a sittable thing not yet in the Register, off the screen that way
  const finds = [];
  for (let i = 0; i < 3; i++) {
    const f = document.createElement('div');
    f.className = 'find-paw';
    f.innerHTML = pawSvg(true).replace('class="paw on"', 'class="paw-q"');
    parent.appendChild(f);
    finds.push(f);
  }

  const fadeEl = document.createElement('div');
  fadeEl.className = 'fade';
  parent.appendChild(fadeEl);

  const card = document.createElement('div');
  card.className = 'endcard';
  card.innerHTML =
    '<h1></h1><div class="tallies"><div class="t-reg"></div><div class="t-mom"></div></div><div class="next"></div><div class="btns"><button type="button" class="cont-ch" style="display:none">Continue</button><button type="button" class="reg">The Register</button><button type="button" class="again">Play again</button></div>';
  parent.appendChild(card);
  const api = { onReplay: null, onBook: null, onContinue: null };
  card.querySelector('.again').addEventListener('click', () => {
    if (api.onReplay) api.onReplay();
    else window.location.reload();
  });
  card.querySelector('.cont-ch').addEventListener('click', () => {
    if (api.onContinue) api.onContinue();
  });
  card.querySelector('.reg').addEventListener('click', () => {
    if (api.onBook) api.onBook();
  });

  const titleEl = document.createElement('div');
  titleEl.className = 'title';
  titleEl.innerHTML = '<h1 class="t1">Phoebus &amp; Pip</h1><div class="t2">Spring</div><div class="t3">'+pawSvg(true)+'Tap to begin</div><div class="t-menu"></div>';
  parent.appendChild(titleEl);

  const arrow = document.createElement('button');
  arrow.type = 'button';
  arrow.setAttribute('aria-label', 'Walk to the paw print');
  arrow.className = 'edge-arrow';
  arrow.innerHTML = '<i></i>';
  parent.appendChild(arrow);

  // a chapter title card: season and name over the garden, then gone
  const chapterCard = document.createElement('div');
  chapterCard.className = 'chapter-card';
  chapterCard.innerHTML = '<div class="cc-num"></div><div class="cc-season"></div><div class="cc-title"></div>';
  parent.appendChild(chapterCard);

  // a short caption over the black between two parts of the day ("Evening.")
  const captionEl = document.createElement('div');
  captionEl.className = 'caption';
  parent.appendChild(captionEl);

  let hintText = '';
  let hintGate = true; // (false while control is taken away: see gateHint)
  return Object.assign(api, {
    showCaption(text) {
      captionEl.textContent = text;
      captionEl.classList.add('show');
    },
    hideCaption() {
      captionEl.classList.remove('show');
    },
    /** the chapter being played: the pill at the top, the title screen's season, the end card's text */
    setChapter({ season, title, endCard }) {
      setHeading(season,title);
      titleEl.querySelector('.t2').textContent = season;
      endCardText = endCard || springEndCard;
    },
    /** show the chapter title card (the script holds it for as long as it likes, in game time, then calls hideChapterCard) */
    showChapterCard(numeral, season, title) {
      chapterCard.querySelector('.cc-num').textContent = `Chapter ${numeral}`;
      chapterCard.querySelector('.cc-season').textContent = season;
      chapterCard.querySelector('.cc-title').textContent = title;
      chapterCard.classList.add('show');
    },
    hideChapterCard() {
      chapterCard.classList.remove('show');
    },
    toasts,
    backBtn,
    lookHint,
    finds,
    bookBtn, hint,
    muteBtn,
    arrow,
    setArrow(show, x, y, deg) {
      arrow.disabled = !show;
      arrow.style.opacity = show ? '1' : '0';
      if (show) arrow.style.transform = `translate(${x}px,${y}px) rotate(${deg}deg)`;
    },
    dialogue,
    /**
     * Title moment over the garden. With no saved game it resolves 'new' on the first tap or key. With one it offers
     * Continue and Start again (which asks first), and, once more than one chapter is open, a chapter list.
     * Resolves 'new' | 'continue' | { chapter }.
     */
    showTitle({ save = null, chapters = [] } = {}) {
      titleEl.classList.add('show');
      const menu = titleEl.querySelector('.t-menu');
      const tap = titleEl.querySelector('.t3');
      menu.innerHTML = '';
      return new Promise((res) => {
        const finish = (v) => {
          document.removeEventListener('pointerdown', go);
          window.removeEventListener('keydown', go);
          titleEl.classList.remove('show');
          menu.innerHTML = '';
          setTimeout(() => res(v), 180);
        };
        const btn = (label, fn, cls = '') => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 't-btn ' + cls;
          b.textContent = label;
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            fn();
          });
          b.addEventListener('pointerdown', (e) => e.stopPropagation());
          menu.appendChild(b);
          return b;
        };
        const main = () => {
          menu.innerHTML = '';
          if (save) btn('Continue', () => finish('continue'), 'primary');
          else btn('Choose chapter', pick, 'primary');
          btn('Start again', confirm, '');
          if (save && chapters.length > 1) btn('Chapters', pick, '');
        };
        const confirm = () => {
          menu.innerHTML = '<div class="t-ask">Start again? This clears your saved game.</div>';
          btn('Yes, start again', () => finish('new'), 'danger');
          btn('Keep my game', main, 'primary');
        };
        const pick = () => {
          menu.innerHTML = '<div class="t-ask">Chapters</div>';
          for (const c of chapters) {
            const b = btn(`${c.numeral}. ${c.season}`, () => finish({ chapter: c.id }), 'volume');
            b.insertAdjacentHTML('afterbegin',emblem(c.season));
          }
          btn('Back', main, '');
        };
        const go = (e) => {
          if (e.type === 'keydown' && !['Space', 'Enter'].includes(e.code)) return;
          finish('new');
        };
        if (save || chapters.length > 1) {
          tap.style.display = 'none';
          main();
        } else {
          tap.style.display = '';
          setTimeout(() => {
            document.addEventListener('pointerdown', go);
            window.addEventListener('keydown', go);
          }, 400);
        }
      });
    },
    hideTitle() {
      titleEl.classList.remove('show');
    },
    hideEndCard() {
      card.classList.remove('show');
    },
    setHint(text) {
      if (text === hintText) return;
      hintText = text;
      if (!text) {
        hint.classList.remove('show');
        return;
      }
      hint.classList.remove('show');
      setTimeout(() => {
        if (hintText !== text) return;
        hint.textContent = text;
        if (hintGate) hint.classList.add('show');
      }, 60);
    },
    hideHint() {
      hintText = null;
      hint.classList.remove('show');
    },
    /** a hint is only ever on screen while the player has control (main.js says so every frame); it comes back with control */
    gateHint(on) {
      if (on === hintGate) return;
      hintGate = on;
      hint.classList.toggle('show', on && !!hintText && hint.textContent === hintText);
    },
    setDebug(text) {
      if (dbg) dbg.textContent = text;
    },
    /** to: 0 = clear, 1 = black */
    fade(to, ms = 1000) {
      fadeEl.style.transition = `opacity ${ms}ms ease`;
      fadeEl.style.opacity = String(to);
      return new Promise((r) => setTimeout(r, ms));
    },
    /** the end card. `o.heading` / `o.next` replace the chapter's own (a chapter that is not finished yet: "To be continued") */
    showEndCard(tallies, next = null, o = {}) {
      const cb = card.querySelector('.cont-ch');
      cb.style.display = next ? '' : 'none';
      if (next) cb.textContent = `Continue: ${next.season}`;
      card.querySelector('h1').textContent = o.heading || endCardText.heading;
      card.querySelector('.t-reg').textContent = tallies ? tallies.register : '';
      // the moments this player was there for, as a short keepsake list (nothing for the ones not found; no count)
      const mom = card.querySelector('.t-mom');
      mom.innerHTML = '';
      const found = tallies && Array.isArray(tallies.moments) ? tallies.moments : [];
      if (found.length) {
        const hd = document.createElement('div');
        hd.className = 'ks-h';
        hd.textContent = 'You were there for:';
        const ul = document.createElement('ul');
        ul.className = 'ks';
        for (const t of found) {
          const li = document.createElement('li');
          li.textContent = t;
          ul.appendChild(li);
        }
        mom.append(hd, ul);
      }
      card.querySelector('.next').textContent = o.next !== undefined ? o.next : endCardText.next;
      card.classList.add('show');
    },
  });
}
