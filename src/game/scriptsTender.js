import { state } from './state.js';
import { active } from '../chapters/active.js';
import * as tender from '../story/tender.js';

/**
 * The tender layer's verb scenes, for every chapter: Blink on Pip, and the Bath lesson (Bath on Phoebus himself).
 *
 * BLINK. `tender.blink[chapter]` holds { first, second, later: [[lines]...] } (any of them may be missing: the scene falls back to
 * `later`, then to a wordless blink). The count is kept in state.flags.blinks[chapter] (it saves with the flags), so first, second
 * and the cycle of `later` survive a reload. To give a later chapter its own blinks, write tender.blink.summer = { first, ... } in the
 * story data; nothing here changes. The stagings of the failed blinks are keyed by what the action line says (a wink, forgetting, a
 * flinch, a sneeze, or "nearly gets it").
 */
export function addTenderScripts(env) {
  const { def, g, P, pip } = env;
  const T = () => g.tender;

  /** both sit, facing each other a short way apart, side-on to the camera, in a close two-shot */
  const faceToFace = async (c, gap = 0.8) => {
    let p = c.standOff(pip.pos.x, pip.pos.z, gap, P.pos);
    // (the last step is taken without the nav grid: the spot must be clear of the scenery, so swing round her until it is)
    const clear = (q) => {
      // (his middle, and his back end: he will sit facing her)
      const a = Math.atan2(pip.pos.x - q.x, pip.pos.z - q.z);
      const back = P.dims.bodyL * 0.75;
      return !P.col.blocked(q.x, q.z, P.radius + 0.12) && !P.col.blocked(q.x - Math.sin(a) * back, q.z - Math.cos(a) * back, P.radius + 0.12);
    };
    if (!clear(p)) {
      const a0 = Math.atan2(p.x - pip.pos.x, p.z - pip.pos.z);
      for (let k = 1; k <= 12; k++) {
        const a = a0 + Math.ceil(k / 2) * 0.45 * (k % 2 ? 1 : -1);
        const q = { x: pip.pos.x + Math.sin(a) * gap, z: pip.pos.z + Math.cos(a) * gap };
        if (clear(q)) {
          p = q;
          break;
        }
      }
    }
    if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > 0.12) await c.go(p.x, p.z, { speed: 1.4 });
    await c.turn({ x: pip.pos.x, z: pip.pos.z });
    pip.mode = 'stand';
    pip.faceToward(P.pos.x, P.pos.z);
    await c.wait(0.35);
    P.mode = 'sit';
    pip.mode = 'sit';
    P.express('fond');
    pip.express('curious');
    // (stage blocking: each turns a little out toward the camera, so that both faces are seen, three-quarters on)
    const n = T().twoShot({ dist: 1.4, up: 0.24, rate: 2.0, look: -0.05 }); // (close: her face is small, and it is the one we need)
    const cp = g.camera.position;
    const cheat = (cat, other, k) => {
      const toO = Math.atan2(other.pos.x - cat.pos.x, other.pos.z - cat.pos.z);
      // (the camera as it will be: on the normal of the two-shot)
      const toC = Math.atan2(n.x, n.z);
      let d = toC - toO;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      cat.face(toO + d * k);
    };
    void cp;
    cheat(P, pip, 0.68); // (both faces have to be read: most of each to the camera)
    cheat(pip, P, 0.78);
    c.pipStaged = true; // (she stays turned as placed: a line of hers must not square her up to him, her back to us)
    await c.wait(0.9);
    T().twoShot({ dist: 1.4, up: 0.24, rate: 2.0, look: -0.05 });
    await c.wait(0.6);
  };

  const herSide = () => T().sideOf(P, pip);
  const blinkHim = (hold = 0) => P.anim.perform('slowBlink', { side: herSide(), hold });
  /** a look at the other cat: the head goes part of the way, the eyes the rest (so both faces stay to the camera) */
  const look = (cat, at, pitch = 0.05, k = cat === P ? 0.35 : 0.45) => {
    const yaw = Math.atan2(at.pos.x - cat.pos.x, at.pos.z - cat.pos.z);
    let d = yaw - cat.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    cat.look(Math.max(-1.3, Math.min(1.3, d * k)), pitch);
  };

  // the failed blinks, by what the line says she does
  const failFor = (text) => (/wink/i.test(text) ? 'wink' : /forget/i.test(text) ? 'forget' : /flinch|fast/i.test(text) ? 'flinch' : /sneeze|screws/i.test(text) ? 'sneeze' : /nearly/i.test(text) ? 'nearly' : 'flinch');

  /** one of her tries (a promise that ends when the face is done) */
  const herTry = async (c, kind) => {
    const s = -herSide();
    pip.express('curious');
    if (kind === 'sneeze') {
      pip.express('proud');
      await c.A(pip.anim.perform('sneeze', { side: s }));
      pip.express('happy');
    } else if (kind === 'wink') {
      pip.express('happy');
      await c.A(pip.anim.perform('wink', { side: s }));
    } else if (kind === 'forget') {
      pip.express('content');
      const f = pip.anim.perform('forget', { side: s, hold: 0.6 });
      // he waits: he looks at her, then (a long moment) a very small tilt of the head
      await c.wait(1.6);
      P.anim.headLean = 0.12 * herSide();
      await c.A(f);
      P.anim.headLean = 0;
      pip.express('happy');
    } else if (kind === 'flinch') {
      pip.express('stunned');
      c.bg(c.pplay('flinch', { dur: 0.7, silent: true }));
      await c.A(pip.anim.perform('flinch', { side: s }));
      pip.express('curious');
    } else {
      // nearly: slow, nearly right, then ruined by looking pleased
      await c.A(pip.anim.perform('slowBlink', { side: s }));
      pip.express('happy');
      c.bg(c.pplay('hop', { dur: 0.35 }));
    }
  };

  /**
   * WINTER: she has it now. He blinks, she blinks back, properly, and they hold it (tender.blink.winter `first` / `later`). Never the
   * Spring "gets it wrong" stagings, and never Spring's lines: with nothing written, it is a wordless mutual blink.
   */
  const mutual = async (c, lines, kind) => {
    const text = (lines[0] && lines[0].text) || '';
    const herFirst = /she blinks first/i.test(text);
    const slow = /no(?:t| one|ne of them is) in any hurry|neither of them/i.test(text);
    const both = async () => {
      if (herFirst) {
        // she does it first; he finds he was already doing it (his starts a breath after hers, and they meet, shut)
        const a = pip.anim.perform('slowBlink', { side: -herSide(), hold: 0.9 });
        await c.wait(0.3);
        P.express('fond');
        await c.A(Promise.all([a, blinkHim(0.6)]));
      } else {
        await c.A(blinkHim(slow ? 0.7 : 0.35));
        await c.wait(0.35);
        pip.express('content');
        await c.A(pip.anim.perform('slowBlink', { side: -herSide(), hold: slow ? 0.9 : 0.5 }));
      }
      // and they hold it: eyes soft, nobody looking away
      P.anim.eyesShut = 0.35;
      pip.anim.eyesShut = 0.35;
      await c.wait(slow ? 1.6 : 1.0);
      P.anim.eyesShut = 0;
      pip.anim.eyesShut = 0;
    };
    if (!lines.length) {
      await both();
      return;
    }
    await c.line(0, async () => {
      await c.wait(0.4);
      await both();
    });
    if (kind === 'first' && lines.length > 1) {
      // (his thought: when did she get that good) a long look at her, and a smaller blink of his own
      await c.line(1, async () => {
        P.express('stunned');
        await c.wait(0.9);
        P.express('fond');
        await c.A(blinkHim(0.2));
      });
    }
    await c.rest(1);
  };

  def('pip', 'blink', async (c) => {
    const ch = active.id;
    const proper = ch === 'winter'; // (by Winter she does it right: tender.blink.winter)
    const B = tender.blink[ch] || (proper ? {} : tender.blink.spring);
    const flags = (state.flags.blinks ||= {});
    const n = flags[ch] || 0;
    flags[ch] = n + 1;
    if (g.save) g.save.write();
    let lines;
    let kind;
    if (n === 0 && B.first) [lines, kind] = [B.first, 'first'];
    else if (n === 1 && B.second) [lines, kind] = [B.second, 'second'];
    else {
      const later = B.later || (proper ? [[]] : tender.blink.spring.later);
      const k = (n - (B.first ? 1 : 0) - (B.second ? 1 : 0)) % later.length;
      [lines, kind] = [later[(k + later.length) % later.length], 'later'];
    }
    c.lines = lines;
    c.blinkKind = kind;
    await faceToFace(c);
    look(P, pip, 0.12);
    look(pip, P, -0.08);
    if (proper) {
      await mutual(c, lines, kind);
    } else if (kind === 'first') {
      // 0: He looks at her, and closes his eyes, slowly, and opens them again.
      await c.line(0, async () => {
        await c.wait(0.5);
        await c.A(blinkHim(0.15));
        await c.wait(0.4);
      });
      // 1: Have you got something in your eye?
      await c.line(1, async () => {
        pip.express('curious');
        pip.anim.headLean = 0.22 * herSide();
        await c.wait(0.3);
      });
      // 2: No. (and he does it again)
      await c.line(2, async () => {
        P.look(0.7 * -herSide(), 0.0);
        P.express('proud');
        await c.wait(1.0);
        look(P, pip, 0.12);
        P.express('fond');
        await c.wait(0.5);
        await c.A(blinkHim());
      });
      // 3: You did it again.
      await c.line(3, async () => {
        pip.anim.headLean = -0.18 * herSide();
        pip.express('happy');
        c.bg(c.pplay('hop', { dur: 0.35 }));
      });
      // 4: It doesn't mean anything.
      await c.line(4, async () => {
        P.look(0.75 * -herSide(), -0.05);
        P.express('proud');
      });
      // 5: (thought) It means a great deal. I am not explaining it. She'll get there.
      await c.line(5, async () => {
        await c.wait(0.6);
        look(P, pip, 0.15);
        P.express('fond');
        pip.anim.headLean = 0;
      });
    } else if (kind === 'second') {
      await c.wait(0.3);
      await c.A(blinkHim());
      // 0: Pip screws both eyes shut as hard as she can, holds it, and opens them very wide.
      await c.line(0, () => herTry(c, 'sneeze'));
      // 1: Like that?
      await c.line(1, async () => {
        pip.express('happy');
        pip.anim.headLean = 0.15 * herSide();
      });
      // 2: Nearly. Less like a sneeze.
      await c.line(2, async () => {
        P.express('fond');
        await c.wait(0.4);
        P.anim.headLean = 0.08 * herSide();
      });
      P.anim.headLean = 0;
      pip.anim.headLean = 0;
    } else {
      // wordless: he blinks; she tries; it is slightly wrong each time in a different way
      const text = (lines[0] && lines[0].text) || '';
      await c.line(0, async () => {
        await c.wait(0.3);
        await c.A(blinkHim());
        await c.wait(0.3);
        await herTry(c, failFor(text));
        await c.wait(0.4);
        if (/let it go/i.test(text)) {
          P.look(0.6 * -herSide(), 0);
          pip.look(0.5 * herSide(), 0);
          await c.wait(0.8);
        }
      });
      await c.rest(1);
    }
    await c.wait(0.5);
    pip.anim.headLean = 0;
    P.anim.headLean = 0;
  });

  // ---------------------------------------------------------------------------------------------- the Bath lesson (Bath on himself)

  def('phoebus', 'bath', async (c) => {
    const rounds = tender.toys.bathLesson.rounds;
    const r = state.flags.bathRound || 0;
    if (!state.flags.bathLesson || r >= rounds.length) {
      // (after the lesson: he simply washes, with no text)
      P.express('content');
      await c.play('groom', { dur: 3.0, leg: 1 });
      P.express('proud');
      return;
    }
    state.flags.bathRound = r + 1;
    c.lines = rounds[r];
    // she comes and sits facing him to watch (they mirror each other), in the same close two-shot as the blinks
    if (c.pipOn && Math.hypot(pip.pos.x - P.pos.x, pip.pos.z - P.pos.z) > 1.6) {
      const p = c.standOff(P.pos.x, P.pos.z, 0.9, pip.pos);
      await c.A(pip.goTo(p.x, p.z, { speed: 2.2, tol: 0.1 }));
    }
    await faceToFace(c, 0.85);
    P.express('proud');
    if (r === 0) {
      // He licks a paw. Pip licks a paw. It is the same side as his, which on her is the wrong one.
      await c.line(0, async () => {
        P.express('content');
        const his = c.play('groom', { dur: 3.2, variant: 'pawLook', leg: 1 });
        await c.wait(1.1);
        pip.express('content');
        const hers = c.pplay('groom', { dur: 3.0, variant: 'pawLook', leg: 1 });
        await his;
        P.express('proud');
        await hers;
        pip.express('happy');
      });
    } else if (r === 1) {
      // He washes an ear. Pip washes where she believes her ear to be. It is her eye.
      await c.line(0, async () => {
        P.express('content');
        const his = c.play('groom', { dur: 3.4, leg: 1 });
        await c.wait(1.0);
        pip.express('content');
        const hers = c.pplay('groom', { dur: 3.2, variant: 'eye', leg: 0 });
        await his;
        P.express('proud');
        await hers;
      });
      // Got it.
      await c.line(1, async () => {
        pip.express('proud');
        c.bg(c.pplay('hop', { dur: 0.35 }));
      });
    } else {
      // He washes his tail, with dignity. Pip goes for her tail. Her tail leaves. She follows it round twice and sits down, having washed nothing.
      await c.line(0, async () => {
        P.express('content');
        const his = c.play('lickTail', { dur: 3.6, leg: herSide() > 0 ? 1 : 0 });
        await c.wait(1.2);
        pip.mode = 'stand';
        pip.express('curious');
        await c.wait(0.4);
        pip.express('happy');
        await c.pplay('tailChase', { dur: 3.4 });
        await c.pplay('tailChase', { dur: 3.0 });
        pip.mode = 'sit';
        pip.express('stunned');
        await his;
        P.express('proud');
        await c.wait(0.4);
        pip.express('content');
      });
      // That will do.
      await c.line(1, async () => {
        look(P, pip, 0.15);
        P.express('fond');
      });
      g.ui.hideHint();
    }
    await c.wait(0.3);
  });
}
