import './pet.css';
import { snd } from '../game/sound.js';

const icon = shape => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">'+shape+'</svg>';
const heartCat = icon('<path d="M3 12 3.6 5l5 3a10 10 0 0 1 6.8 0l5-3 .6 7c2 11-20 11-18 0Z"/><path d="M6.7 13q1.5 1.9 3 0m4.6 0q1.5 1.9 3 0M11.4 16h1.2"/><path stroke="none" fill="#ffad89" d="M12 6C3.6 1.2 10-.9 12 1.7 14-.9 20.4 1.2 12 6"/>');
const close = icon('<path d="m6 6 12 12M6 18 18 6"/>');
const zoom = sign => icon('<circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6'+(sign?'M10 7v6':'')+'"/>');
const done = icon('<path d="m4 12 5 5L20 6"/>');
const swap = icon('<path d="M4 8h15l-4-4m5 12H5l4 4"/>');
const feather = icon('<path d="M4 21 16 9M7 18Q3 13 12 5Q16 2 21 3Q21 9 18 12L14 13L16 14Q11 20 7 18Z"/>');

// Small bookplate illustrations for the two names in the chooser.
function portrait(pip) {
  const ink = pip ? '#91452b' : '#332735';
  return '<svg viewBox="0 0 80 72" aria-hidden="true">' +
    '<path fill="'+ink+'" d="M10 38Q6 7 12 4Q18 2 31 15Q40 12 49 15Q64 2 69 4Q75 6 70 38Q80 66 40 68Q0 66 10 38"/>' +
    '<path fill="'+(pip?'#ed9948':'#373342')+'" d="M13 35Q9 4 15 8L31 19Q40 15 49 19L65 8Q71 6 67 35Q79 63 40 65Q1 64 13 35"/>' +
    '<path fill="#df9380" d="M16 28 14 12 25 22ZM64 28 66 12 55 22Z"/>' +
    (pip?'<path fill="#af582c" d="M36 17q4 22 8 0m-17 1q5 14 6 9l-1-11m16 0-1 11q1 5 6-9M12 35l10 2-11 3m57-5-10 2 11 3"/>':'<path fill="#ffefda" d="M40 30Q40 50 17 49Q15 63 40 65L62 51Q46 46 40 30Z"/>')+
    '<path fill="#fff1d7" d="M21 53Q22 47 40 45Q58 47 59 53Q55 65 40 65Q25 65 21 53"/>' +
    '<g fill="none" stroke="#211e27" stroke-linecap="round" stroke-width="3"><path d="M20 39q5 6 11 0m18 0q5 6 11 0"/></g>' +
    '<path fill="'+ink+'" d="M35 50q5-4 10 0l-5 4Z"/><path d="M33 55q4 3 7-1 3 4 7 1" stroke="'+ink+'" stroke-width="2" fill="none"/>' +
    '<path stroke="#ba9978" fill="none" stroke-width="1.6" d="m28 53-25-4m25 7L4 59m48-6 25-4m-25 7 24 3"/></svg>';
}

const tips = [
  'Rub behind an ear in little circles.',
  'Rest a finger on the nose, then lift.',
  'Rest your finger on a cheek.',
  'Try a scratch under the chin.',
];
const wideTips = [
  'Stroke from the shoulders to the tail.',
  'Give a little paw a tap.',
  'Try going the other way.',
  'Rub back and forth in one spot.',
];

export function petUI(g, actions) {
  const button = document.createElement('button');
  button.className = 'pet-open';
  button.hidden = true;
  button.setAttribute('aria-haspopup','dialog');
  button.innerHTML = heartCat + 'Pet &amp; play';
  document.getElementById('ui').appendChild(button);
  const panel = document.createElement('dialog');
  panel.className = 'pet-panel';
  panel.setAttribute('aria-label','Pet or play with a cat');
  panel.innerHTML =
    '<div class="pet-picker"><h2>Who needs a fuss?</h2>'+
      '<button class="pet-cancel" aria-label="Cancel">'+close+'</button>'+
      '<div class="pet-options"><button data-cat="phoebus">'+portrait(false)+'Phoebus</button>'+
      '<button data-cat="pip">'+portrait(true)+'Pip</button></div></div>'+
    '<div class="pet-view"><div class="pet-pad"></div><div class="pet-name"></div>'+
      '<button class="pet-play"></button>'+
      '<button class="pet-sound" aria-label="Sound">'+g.ui.muteBtn.innerHTML+'</button>'+
      '<div class="pet-foot"><div class="pet-tip"></div><div class="pet-tools">'+
      '<button class="pet-wide"></button><button class="pet-other"></button>'+
      '<button class="pet-done">'+done+'Done</button></div></div></div>';
  document.getElementById('app').appendChild(panel);
  const el = name => panel.querySelector('.pet-'+name);
  const pad = el('pad'), tip = el('tip'), sound = el('sound'), other = el('other');
  let index = 0, since = 0, wide = false, playing = false;
  function soundState() {
    sound.classList.toggle('off',snd.muted);
    sound.setAttribute('aria-pressed',String(!snd.muted));
  }
  button.onclick = actions.open;
  el('cancel').onclick = el('done').onclick = actions.close;
  panel.addEventListener('cancel', e => { e.preventDefault(); actions.close(); });
  panel.onclick = e => { if (e.target===panel) actions.close(); };
  panel.oncontextmenu = e => e.preventDefault();
  sound.onclick = () => { g.ui.muteBtn.click(); soundState(); };
  for (const b of panel.querySelectorAll('[data-cat]')) b.onclick = () => actions.choose(g[b.dataset.cat]);
  other.onclick = actions.switchCat;
  el('play').onclick = actions.play;
  el('wide').onclick = () => actions.zoom(wide ? 0 : 1);

  function suggest(n) {
    index = n%tips.length;
    since = 0;
    tip.textContent = (wide?wideTips:tips)[index];
  }
  function setZoom(next) {
    wide = next;
    el('wide').innerHTML = zoom(wide) + (wide?'Closer':'Whole cat');
    suggest(0);
  }
  const guide = 'Drag the feather down to the paws.';
  function setPlay(on) {
    playing = on;
    el('play').innerHTML = on ? heartCat+'Pet' : feather+'Play';
    el('wide').hidden = on;
    if (on) {
      pad.replaceChildren();
      tip.textContent = guide;
      since = 0;
    } else suggest(0);
  }
  return {
    button, pad, panel,
    playing: setPlay,
    beat(event) {
      since = 0;
      if (event === 'catch') tip.textContent = 'Caught! Give it a little tug.';
      else if (event === 'hit') tip.textContent = 'Hold it still for a catch.';
      else if (event === 'miss') tip.textContent = 'So close!';
      else tip.textContent = guide;
    },
    open(available) {
      for (const b of panel.querySelectorAll('[data-cat]')) b.hidden = !available(g[b.dataset.cat]);
      panel.classList.remove('stroking');
      panel.showModal();
      el('cancel').focus({preventScroll:true});
    },
    show(cat, canSwitch, far) {
      pad.replaceChildren();
      const pip = cat === g.pip;
      el('name').textContent = pip ? 'Pip' : 'Phoebus';
      other.hidden = !canSwitch;
      other.innerHTML = swap + (pip ? 'Phoebus' : 'Pip');
      other.setAttribute('aria-label','Switch to '+(pip ? 'Phoebus' : 'Pip'));
      panel.classList.add('stroking');
      document.getElementById('ui').hidden = true;
      setZoom(far);
      setPlay(false);
      soundState();
      el('done').focus({preventScroll:true});
    },
    update(dt, far, down) {
      if (playing) {
        since += dt;
        if (since > 2 && tip.textContent !== guide) tip.textContent = guide;
        return;
      }
      if (wide !== far) setZoom(far);
      since += dt;
      if (!down && since > 6.5) suggest(index+1);
    },
    response(key, x, y, radius) {
      // A fleeting brush of gold beside the finger. The face stays clear.
      const spark = document.createElement('i');
      spark.className = 'pet-fleck';
      spark.style.left = Math.min(innerWidth-42, Math.max(36,x + (x<innerWidth/2 ? -1:1)*.4*radius))+'px';
      spark.style.top = Math.max(83,y-Math.max(30,radius*.38))+'px';
      spark.innerHTML = ['purr','hold','circle','paw'].includes(key) ?
        '<svg viewBox="0 0 30 28"><path fill="#ffb096" d="M15 26C-15 8 10-6 15 7 20-6 45 8 15 26"/></svg>' :
        '<svg viewBox="0 0 30 28"><path fill="none" stroke="#fff1b5" stroke-width="3" stroke-linecap="round" d="m5 18 4 5M12 6l5 10m8-11v8"/></svg>';
      pad.appendChild(spark);
      spark.onanimationend = () => spark.remove();
    },
    close() {
      panel.close();
      pad.replaceChildren();
      document.getElementById('ui').hidden = false;
      panel.classList.remove('stroking');
    },
  };
}

