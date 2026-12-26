
// From BloomPass Classic, MIT license.
  function pyramid(data, w, h) {
    let gray = new Uint8Array(w * h);
    for(let i = 0, k = 0; i < gray.length; i++, k += 4)gray[i] = data[k] + 2 * data[k + 1] + data[k + 2] >> 2;
    const levels = [
      {
        w,
        h,
        gray
      }
    ];
    while(w > 104 && h > 60){
      const W = w >> 1, H = h >> 1, g = new Uint8Array(W * H);
      for(let y = 0, i = 0; y < H; y++) for (let x = 0, k = y * 2 * w; x < W; x++, i++, k += 2)g[i] = gray[k] + gray[k + 1] + gray[k + w] + gray[k + w + 1] >> 2;
      gray = g;
      w = W;
      h = H;
      levels.push({
        w,
        h,
        gray
      });
    }
    return levels;
  }
  // Coarse-to-fine translation of the whole canopy. Robust loss reduces the
  // influence of swaying leaves. Reject textureless or inconsistent matches.
  function shift(previous, current) {
    if (!previous || previous[0].w !== current[0].w || previous[0].h !== current[0].h) return {
      dx: 0,
      dy: 0,
      bad: false
    };
    let dx = 0, dy = 0, err = 0;
    for(let l = current.length - 1; l >= 0; l--){
      const { w, h, gray: g } = current[l], p = previous[l].gray, coarse = l === current.length - 1;
      const rx = coarse ? Math.min(19, Math.floor(w * .26)) : 2, ry = coarse ? Math.min(19, Math.floor(h * .26)) : 2;
      dx *= 2;
      dy *= 2;
      let best = Infinity, xx = dx, yy = dy;
      const sx = Math.max(1, Math.floor(w / 33)), sy = Math.max(1, Math.floor(h / 25));
      const left = Math.max(1, rx - dx), right = Math.min(w - 1, w - rx - dx), top = Math.max(1, ry - dy), bottom = Math.min(h - 1, h - ry - dy);
      for(let v = dy - ry; v <= dy + ry; v++) for (let u = dx - rx; u <= dx + rx; u++){
        let sum = 0, count = 0, inc = v * w + u;
        for(let y = top; y < bottom; y += sy) for (let x = left, k = y * w + left; x < right; x += sx, k += sx){
          sum += Math.min(52, Math.abs(p[k] - g[k + inc]));
          count++;
        }
        const cost = sum / Math.max(1, count) + .018 * (Math.abs(u - dx) + Math.abs(v - dy));
        if (cost < best) {
          best = cost;
          xx = u;
          yy = v;
        }
      }
      dx = xx;
      dy = yy;
      err = best;
    }
    return {
      dx,
      dy,
      bad: err > 25 || Math.abs(dx) > current[0].w * .265 || Math.abs(dy) > current[0].h * .265
    };
  }

  class Tracker {
    constructor(w, h, axis, minHits = 3, minSeconds = .16, classic = false){
      this.confirmedGap = classic ? 1.7 : 1.0;
      this.pendingGap = classic ? .38 : .42;
      this.minHits = minHits;
      this.minSeconds = minSeconds;
      this.w = w;
      this.h = h;
      this.axis = axis;
      this.live = [];
      this.guardEdges = false;
      this.rows = [];
      this.old = null;
      this.fails = 0;
    }
    step(data, boxes, t) {
      const level = pyramid(data, this.w, this.h), motion = shift(this.old, level);
      this.old = level;
      if (motion.bad) {
        this.fails++;
        motion.dx = 0;
        motion.dy = 0;
      }
      const { dx, dy } = motion, vert = this.axis === 'v', pad = this.w * .025;
      this.live = this.live.filter((a)=>t - a.last <= (a.item ? this.confirmedGap : this.pendingGap) && a.x > -pad && a.y > -pad && a.x < this.w + pad && a.y < this.h + pad);
      const pairs = [];
      for (const a of this.live){
        a.x += dx;
        a.y += dy;
        a.matched = false;
        for(let j = 0; j < boxes.length; j++){
          let b = boxes[j];
          const e = Math.hypot(b.x - a.x, b.y - a.y), size = Math.max(a.w, a.h, b.w, b.h);
          const gate = Math.max(this.w * .008, size * .8) + this.w * .005 * Math.min(1, t - a.last);
          if (e < gate) pairs.push({
            a,
            j,
            cost: e + Math.abs(b.w - a.w) * .14 + Math.abs(b.h - a.h) * .14
          });
        }
      }
      const used = new Set(), seen = [];
      for (const { a, j } of pairs.sort((a, b)=>a.cost - b.cost)){
        if (a.matched || used.has(j)) continue;
        const b = boxes[j];
        used.add(j);
        a.matched = true;
        a.x = .77 * b.x + .23 * a.x;
        a.y = .77 * b.y + .23 * a.y;
        a.w = Math.round(.57 * b.w + .43 * a.w);
        a.h = Math.round(.57 * b.h + .43 * a.h);
        a.last = t;
        a.hits++;
        a.points.push({...b,t});
        const distance = Math.abs(vert ? a.y - this.h / 2 : a.x - this.w / 2);
        if (distance < a.nearest) {
          a.nearest = distance;
          a.center = t;
        }
        seen.push(a);
      }
      for(let j = 0; j < boxes.length; j++) if (!used.has(j)) {
        const b = boxes[j];
        // A partial rim at entry or exit can yield several small circles.
        // Admit new browser IDs only after the center moves into the row.
        // Observed tracks remain eligible through the last visible frame.
        const edge=Math.min(b.y,this.h-b.y);
        if(this.guardEdges && (edge < .56*b.h ||
           (edge < .16*this.h && b.score < .80))) continue;
        const a = {
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          first: t,
          last: t,
          center: t,
          hits: 1,
          points: [{...b,t}],
          nearest: Math.abs(vert ? b.y - this.h / 2 : b.x - this.w / 2),
          matched: true,
          item: null
        };
        this.live.push(a);
        seen.push(a);
      }
      // Require repeated sightings before counting. Number in first-appearance order.
      seen.sort((a, b)=>a.first - b.first || (vert ? a.y - b.y : a.x - b.x));
      const draw = [];
      for (const a of seen){
        if (a.hits < this.minHits || t - a.first + 1e-6 < this.minSeconds) continue;
        if (!a.item) {
          a.item = {
            id: this.rows.length + 1,
            points: a.points,
            first: a.first,
            confirmed: t,
            last: t,
            center: a.center,
            hits: a.hits,
            skip: false
          };
          this.rows.push(a.item);
        }
        Object.assign(a.item, {
          last: t,
          center: a.center,
          hits: a.hits
        });
        draw.push([
          a.item.id,
          Math.round(a.x),
          Math.round(a.y),
          a.w,
          a.h
        ]);
      }
      // Bridge a single brief miss while the camera keeps moving.
      if (!motion.bad) {
        for (const a of this.live) if (a.item && !a.matched && t - a.last <= .145 && a.x > 0 && a.x < this.w && a.y > 0 && a.y < this.h) {
          if (!draw.some((b)=>Math.hypot(b[1] - a.x, b[2] - a.y) < this.w * .008)) draw.push([
            a.item.id,
            Math.round(a.x),
            Math.round(a.y),
            a.w,
            a.h
          ]);
        }
      }
      return {
        t,
        draw,
        bad: motion.bad,
        dx,
        dy
      };
    }
  }


if(typeof module!=="undefined")module.exports=Tracker;

