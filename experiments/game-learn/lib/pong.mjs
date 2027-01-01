// Independent pong physics matching quilt-arcade games/pong/sheet.mjs.
// Field 100x60, paddles at x=2/98 half-height 6, serve 0.9, +4% return, cap 2.6.

export const W = 100;
export const H = 60;
export const PH = 6;
export const V0 = 0.9;
export const VMAX = 2.6;
export const WIN = 7;
export const PX = { left: 2, right: 98 };

function serveRng(seed, seq) {
  let a = (Math.imul(seed, 2654435761) + Math.imul(seq + 1, 40503)) >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function newMatch(seed = 1) {
  const m = {
    seed,
    seq: 0,
    tick: 0,
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    paddle: { left: H / 2, right: H / 2 },
    score: { left: 0, right: 0 },
    phase: 'play',
    winner: null,
  };
  serve(m);
  return m;
}

export function serve(m) {
  const rnd = serveRng(m.seed, m.seq);
  const dir = rnd() < 0.5 ? -1 : 1;
  const vy = (rnd() * 2 - 1) * 0.6;
  m.ball = { x: W / 2, y: H / 2, vx: dir * V0, vy };
}

export function track(paddle, target, speed, dead = 1.5) {
  let y = paddle;
  if (Math.abs(target - y) > dead) {
    y += Math.sign(target - y) * Math.min(speed, Math.abs(target - y) - dead);
  }
  return Math.max(PH, Math.min(H - PH, y));
}

export function defaultTrack(m) {
  m.paddle.left = track(m.paddle.left, m.ball.y, 0.85);
  m.paddle.right = track(m.paddle.right, m.ball.y, 0.70);
}

export function step(m, controllers = {}) {
  if (m.phase !== 'play') return { over: true };
  if (controllers.left) controllers.left(m, 'left');
  else m.paddle.left = track(m.paddle.left, m.ball.y, 0.85);
  if (controllers.right) controllers.right(m, 'right');
  else m.paddle.right = track(m.paddle.right, m.ball.y, 0.70);

  let { x, y, vx, vy } = m.ball;
  x += vx;
  y += vy;

  if (y < 1) { y = 1 + (1 - y); vy = -vy; }
  else if (y > H - 1) { y = (H - 1) - (y - (H - 1)); vy = -vy; }

  for (const side of ['left', 'right']) {
    const face = PX[side];
    const paddleY = m.paddle[side];
    const reach = Math.abs(y - paddleY) <= PH + 1;
    const atFace = side === 'left'
      ? (x - 1 <= face && x > face - 2.5)
      : (x + 1 >= face && x < face + 2.5);
    const approaching = side === 'left' ? vx < 0 : vx > 0;
    if (atFace && reach && approaching) {
      const speed = Math.min(Math.abs(vx) * 1.04, VMAX);
      vx = side === 'left' ? speed : -speed;
      vy += (y - paddleY) * 0.12;
    }
  }

  m.ball = { x, y, vx, vy };

  let point = null;
  if (x < -3) point = 'right';
  else if (x > W + 3) point = 'left';
  if (point) {
    m.score[point] += 1;
    m.seq += 1;
    serve(m);
  }

  if (m.score.left >= WIN) { m.phase = 'over'; m.winner = 'left'; }
  else if (m.score.right >= WIN) { m.phase = 'over'; m.winner = 'right'; }
  m.tick += 1;
  return { over: m.phase === 'over', point, score: { ...m.score } };
}

export function play(seed, controllers = {}, maxTicks = 20000) {
  const m = newMatch(seed);
  let last = { over: false };
  for (let i = 0; i < maxTicks && !last.over; i++) last = step(m, controllers);
  return {
    seed,
    ticks: m.tick,
    score: { ...m.score },
    winner: m.winner,
    ball: { ...m.ball },
    paddle: { ...m.paddle },
    over: m.phase === 'over',
  };
}

// Predict y at the paddle face, reflecting off walls. Used by intercept policies.
export function predictIntercept(ball, side) {
  const face = PX[side];
  let { x, y, vx, vy } = ball;
  if (side === 'left' && vx >= 0) return y;
  if (side === 'right' && vx <= 0) return y;
  for (let i = 0; i < 400; i++) {
    x += vx;
    y += vy;
    if (y < 1) { y = 1 + (1 - y); vy = -vy; }
    else if (y > H - 1) { y = (H - 1) - (y - (H - 1)); vy = -vy; }
    if (side === 'left' && x <= face + 1) return y;
    if (side === 'right' && x >= face - 1) return y;
  }
  return y;
}
