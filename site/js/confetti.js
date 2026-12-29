const COLOURS = ["#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#0a84ff", "#ff2d55"];

/** Lets paper rain over `canvas` for a few seconds. */
export function confetti(canvas) {
  const ratio = Math.min(devicePixelRatio || 1, 2), width = canvas.clientWidth, height = canvas.clientHeight, ctx = canvas.getContext("2d");
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const between = (a, b) => a + Math.random() * (b - a);
  const bits = Array.from({ length: 180 }, () => ({
    x: between(0, width), y: between(-height * 0.9, -10), speed: between(180, 340), sway: between(10, 40), phase: between(0, 6),
    size: between(7, 13), spin: between(-6, 6), colour: COLOURS[Math.floor(Math.random() * COLOURS.length)],
  }));
  const start = performance.now();
  const draw = (now) => {
    const t = (now - start) / 1000;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!canvas.isConnected || canvas.hidden || t > 9) { canvas.width = canvas.height = 0; return; }
    for (const bit of bits) {
      const y = bit.y + bit.speed * t;
      if (y < -20 || y > height + 20) continue;
      ctx.save();
      ctx.translate(bit.x + Math.sin(t * 2 + bit.phase) * bit.sway, y);
      ctx.rotate(bit.phase + bit.spin * t);
      ctx.scale(1, Math.cos(t * 5 + bit.phase));
      ctx.fillStyle = bit.colour;
      ctx.fillRect(-bit.size / 2, -bit.size / 3, bit.size, bit.size / 1.5);
      ctx.restore();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
