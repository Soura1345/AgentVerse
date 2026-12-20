import { useEffect, useRef } from "react";

// Project a tube following a trefoil curve onto a transparent, single-color mask.
export function Signal() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const { sin, cos, PI, hypot } = Math;
    const dots: number[][] = [];
    for (let i = 0; i < 320; i++) {
      const t = (i * 2 * PI) / 320;
      const x = sin(t) + 2 * sin(2 * t);
      const y = cos(t) - 2 * cos(2 * t);
      const z = -sin(3 * t);
      const dx = cos(t) + 4 * cos(2 * t);
      const dy = -sin(t) + 4 * sin(2 * t);
      const dz = -3 * cos(3 * t);
      const xy = hypot(dx, dy);
      const length = hypot(xy, dz);
      // Two unit vectors orthogonal to the tangent span each cross section.
      for (let j = 0; j < 44; j++) {
        const a = (j * 2 * PI) / 44;
        const u = (dy * cos(a) + ((dx * dz) / length) * sin(a)) / xy;
        const v = (-dx * cos(a) + ((dy * dz) / length) * sin(a)) / xy;
        const w = (-xy / length) * sin(a);
        if (w < -0.08) continue;
        dots.push([x + 0.69 * u, y + 0.69 * v, z + 0.69 * w, w, u, v]);
      }
    }
    dots.sort((a, b) => a[2] - b[2]);
    ctx.clearRect(0, 0, 1200, 1080);
    ctx.save();
    ctx.translate(530, 598);
    ctx.rotate(-0.44);
    ctx.scale(146, 146);
    for (const [x, y, z, w, u, v] of dots) {
      const light = Math.max(0, 0.54 * w - 0.25 * u - 0.48 * v + 0.14 * z);
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, 0.071, 0, 2 * PI);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = Math.min(1, 0.28 + light);
      ctx.beginPath();
      ctx.arc(x, y, 0.018 + 0.028 * light, 0, 2 * PI);
      ctx.fill();
    }
    ctx.restore();
  }, []);
  return (
    <div className="signal" aria-hidden="true">
      <canvas ref={ref} width="1200" height="1080" />
    </div>
  );
}
