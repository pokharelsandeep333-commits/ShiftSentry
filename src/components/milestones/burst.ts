const COLORS = ["--primary", "--success", "--warning", "--primary-bright", "--danger"];
const PIECES = 90;
const LASTS = 2600;

/**
 * Dots thrown up from an element and falling away, once, on a canvas over the
 * page that takes no clicks. By hand, so it plays with the device's animations
 * turned off, and it leaves nothing behind.
 */
export function burst(from: HTMLElement) {
  const canvas = document.createElement("canvas");
  const paint = canvas.getContext("2d");
  if (!paint) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const [width, height] = [window.innerWidth, window.innerHeight];
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", pointerEvents: "none", zIndex: "49" });
  paint.scale(scale, scale);
  const tokens = getComputedStyle(document.documentElement);
  const colors = COLORS.map((name) => tokens.getPropertyValue(name).trim());
  const box = from.getBoundingClientRect();
  const pieces = Array.from({ length: PIECES }, (_, index) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
    const speed = 420 + Math.random() * 620;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, across: Math.cos(angle) * speed, up: Math.sin(angle) * speed, r: 3 + Math.random() * 4.5, color: colors[index % colors.length], sway: Math.random() * 6 };
  });
  let frame = 0;
  let started = 0;
  const end = () => { cancelAnimationFrame(frame); canvas.remove(); };
  const draw = (time: number) => {
    started ||= time;
    const seconds = (time - started) / 1000;
    if (seconds * 1000 > LASTS) return end();
    paint.clearRect(0, 0, width, height);
    // Air slows them sideways while they fall.
    const drag = (1 - Math.exp(-1.7 * seconds)) / 1.7;
    for (const piece of pieces) {
      paint.globalAlpha = Math.min(1, (LASTS / 1000 - seconds) * 1.6);
      paint.fillStyle = piece.color;
      paint.beginPath();
      paint.arc(piece.x + piece.across * drag + Math.sin(seconds * 3 + piece.sway) * 10 * seconds, piece.y + piece.up * drag + 330 * seconds * seconds, piece.r, 0, Math.PI * 2);
      paint.fill();
    }
    frame = requestAnimationFrame(draw);
  };
  document.body.append(canvas);
  frame = requestAnimationFrame(draw);
  return end;
}
