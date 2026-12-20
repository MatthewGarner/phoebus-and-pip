// All distances are in projected head radii, so a finger and a mouse
// make the same gestures on a kitten, a grown cat or a zoomed portrait.
export class Stroke {
  begin(x, y, radius, t) {
    this.x = this.startX = x;
    this.y = this.startY = y;
    this.scale = Math.max(20, radius);
    this.start = this.last = t;
    this.speed = this.distance = this.dx = this.dy = 0;
    this.reversals = this.turn = this.run = 0;
    this.circleUntil = this.rubUntil = 0;
    this.previous = null;
    this.reversedAt = -1;
  }
  sample(x, y, t) {
    const dx = (x - this.x) / this.scale, dy = (y - this.y) / this.scale;
    const step = Math.hypot(dx, dy);
    if (step < .042) return;
    const dt = Math.max(.008, t - this.last);
    const speed = Math.min(12, step / dt);
    this.speed += (speed - this.speed) * (1 - Math.exp(-15 * dt));
    const angle = Math.atan2(dy, dx);
    if (dt > .28) {
      // A resting hand can start a fresh stroke without lifting.
      this.circleUntil = this.rubUntil = 0;
      this.reversals = this.turn = this.run = 0;
      this.previous = null;
    }
    if (this.previous !== null) {
      const delta = angle - this.previous;
      const arc = Math.atan2(Math.sin(delta), Math.cos(delta));
      if (Math.abs(arc) > 2.18) {
        if (this.run > .085 && this.run < 1.05) {
          this.reversals = t - this.reversedAt < .44 ? this.reversals + 1 : 1;
          this.reversedAt = t;
          if (this.reversals >= 2) this.rubUntil = t + .32;
        }
        this.run = this.turn = 0;
      } else {
        // Count signed turns, so a scribble doesn't become a circle.
        this.turn += arc;
        if (Math.abs(this.turn) > 4.45 && this.run > .56) {
          this.circleUntil = t + .62;
          this.turn = this.run = 0;
        }
      }
    }
    this.dx = dx / step;
    this.dy = dy / step;
    this.x = x;
    this.y = y;
    this.last = t;
    this.previous = angle;
    this.run += step;
    this.distance += step;
  }
  kind(t) {
    if (t - this.last > .38) return 'rest';
    if (t < this.circleUntil) return 'circle';
    if (t < this.rubUntil) return 'scratch';
    if (this.distance < .10) return 'touch';
    return this.speed > 5 && this.run > .58 ? 'swish' : 'stroke';
  }
  tap(t) {
    return t - this.start < .29 && this.distance < .16;
  }
}

