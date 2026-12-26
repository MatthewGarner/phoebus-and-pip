import { learning } from '../story/learning.js';
import { createTouch } from '../cats/touch.js';
import { createPortrait } from '../cats/portrait.js';
import { createFeather } from '../cats/feather.js';
import { petUI } from '../ui/pet.js';
import { clamp } from '../util/geo.js';
import { snd } from './sound.js';

export function createPet(g) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointers = new Map();
  const p = { active: false, cat: null, touch: null, wide: 0, playing: false,
    get camera(){return portrait?.camera;} };
  let portrait, model, pinch, wasPurring, lastVolume = 0, brushing = 0;
  const comfort = new Map();
  const ui = petUI(g, {open, choose, close, zoom, play, switchCat() { choose(other()); }});
  p.button = ui.button;

  function available(cat) {
    return cat.root.visible && cat.visibleScale > .95 && !cat.crossing &&
      (cat === g.player || g.pipAI.enabled && cat.area === g.area);
  }
  function free() {
    return g.cam.canLook() && !g.input.order && !g.stage.busy &&
      !g.moments.busy && !g.verbs.isOpen && !g.ui.book.isOpen && !g.ui.dialogue.visible &&
      !g.tender.sleep && !g.tender.nose && !g.tender.bathLessonOn?.() &&
      !g.noSeparate && !g.purrScripted && !g.player.anim.busy && available(g.player);
  }
  p.offer = enabled => {
    const show = enabled && free();
    if (ui.button.hidden === show) ui.button.hidden = !show;
  };
  // Selecting a name is the only way into the portrait. Even a long
  // press or a two-finger drag over a cat is still a garden gesture.
  function open() {
    if (p.active || g.input.gest || !free()) return;
    g.input._cancel();
    p.active = true;
    wasPurring = !!snd._loops.purr;
    ui.open(available);
  }
  const other = () => p.cat === g.pip ? g.phoebus : g.pip;
  function choose(cat) {
    if (!p.active || !available(cat) || pointers.size) return;
    portrait ||= createPortrait();
    if (p.cat) release();
    p.cat = cat;
    p.touch = createTouch(cat === g.pip, reduced.matches,
      (key,x,y,r) => { if (!reduced.matches) ui.response(key,x,y,r); });
    p.touch.comfort = comfort.get(cat) || 0;
    model = portrait.seat(cat,p.touch,p.wide);
    p.touch.update(model,portrait.camera,0);
    ui.show(cat,available(other()),p.wide >= .5);
    if (p.playing) startToy();
  }
  let echo = null;
  function share(name, style) {
    if (available(g.pip) && available(g.phoebus) && g.pipAI.enabled && g.habits.learn(name, style)) echo = name;
  }
  function startToy() {
    p.feather ||= createFeather(portrait.scene,portrait.camera,key => {
      ui.beat(key);
      if (key === 'catch' && pointers.size) share('feather','ahead');
    });
    portrait.setView(0,0,true,true);
    p.feather.start(model,portrait.height,reduced.matches);
    p.feather.update(0);
    p.feather.pose(0);
    ui.playing(true);
  }
  function play() {
    if (!model || pointers.size) return;
    p.playing = !p.playing;
    if (p.playing) startToy();
    else {
      p.feather.stop();
      ui.playing(false);
    }
  }
  function release() {
    if (p.playing) p.feather.stop();
    p.touch.end(true);
    portrait.leave();
    comfort.set(p.cat,p.touch.comfort);
    stopBrush();
    if (p.touch.shed) g.gardenLife.shed(p.cat);
    p.cat = p.touch = model = null;
    if (lastVolume) snd.loop('purr',wasPurring,{fade:.24,volume:g.purrVolume || .35});
    lastVolume = 0;
  }
  function close() {
    if (!p.active) return;
    cancel();
    if (p.cat) release();
    ui.close();
    p.active = false;
    p.playing = false;
    p.wide = 0;
    comfort.clear();
    g.cam.touch();
    if (echo && free()) {
      g.habits.say(learning[echo]);
      g.pip.anim.tailFlick = .9;
      if (echo === 'purr') g.pip.anim.slowBlink();
      else if (!g.pip.anim.busy) g.pip.play('wiggle', {dur: .65});
    }
    echo = null;
  }
  p.reset = () => { echo = null; close(); };
  p.update = dt => {
    if (!model) return;
    portrait.setView(p.playing ? 0 : p.wide,dt,reduced.matches,p.playing);
    p.touch.update(model,portrait.camera,dt);
    if (!p.playing && p.touch.purring && p.touch.comfort > .4 && !g.habits.lesson('purr')) share('purr','pace');
    if (p.playing) p.feather.update(dt);
    portrait.pose(dt);
    if (p.playing) p.feather.pose(dt);
    const v = p.touch.purring ? .27 + .39*p.touch.comfort + .12*p.touch.roll : 0;
    if (Math.abs(v-lastVolume) > .035) {
      if (v && !lastVolume && !wasPurring) snd.sfx('purrStart',{volume:.6});
      snd.loop('purr',!!v || wasPurring,{volume:v || g.purrVolume || .35,fade:.64});
      lastVolume = v;
    }
    const speed = p.touch.touching ? p.touch.brush : 0;
    if (speed < .07) stopBrush();
    else if (Math.abs(speed - brushing) >= .07) {
      snd.loop('fur',true,{volume:speed});
      brushing = speed;
    }
    ui.update(dt,p.wide>=.5,p.touch.down);
  };
  p.render = renderer => renderer.render(portrait.scene,portrait.camera);

  function zoom(amount) {
    if (!p.cat || p.playing || pointers.size) return;
    p.wide = clamp(amount,0,1);
  }
  function span() {
    const [a,b] = pointers.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  }
  function stopBrush() {
    if (brushing) snd.loop('fur',false);
    brushing = 0;
  }
  function cancel() {
    if (p.playing) p.feather.release(true);
    p.touch?.end(true);
    stopBrush();
    pointers.clear();
    pinch = null;
  }
  const pad = ui.pad;
  pad.onpointerdown = e => {
    if (e.button !== 0 || !model || (p.playing && pointers.size)) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (p.playing) return p.feather.move(e.clientX,e.clientY);
    if (pointers.size === 1) p.touch.begin(e.clientX,e.clientY);
    else {
      p.touch.end(true);
      if (pointers.size === 2) pinch = {start:span(), wide:p.wide};
    }
  };
  pad.onpointermove = e => {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    if (p.playing) return p.feather.move(e.clientX,e.clientY);
    pt.x = e.clientX;
    pt.y = e.clientY;
    if (!pinch) p.touch.move(pt.x,pt.y);
    else if (pointers.size === 2)
      p.wide = clamp(pinch.wide + (pinch.start-span()) / (innerWidth*.41),0,1);
  };
  function up(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (p.playing) return p.feather.release(e.type !== 'pointerup');
    if (!pinch) {
      const cancelled = e.type !== 'pointerup';
      if (!cancelled) p.touch.move(e.clientX,e.clientY);
      p.touch.end(cancelled);
    }
    if (!pointers.size) pinch = null;
  }
  pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = up;
  pad.onwheel = e => { e.preventDefault(); zoom(p.wide+Math.sign(e.deltaY)*.15); };
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',() => { if (document.hidden) cancel(); });
  return p;
}
