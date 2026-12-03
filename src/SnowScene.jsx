// ============================================================
// SnowScene — the DRIFT hero: a plow truck drives in through deep snow,
// its blade throwing a living spray of animated snowflakes that arc off and
// settle down the hill, with ambient snow falling across pines + hills.
// Shared by the app onboarding and the landing page.
//
// Canvas particles (real motion). Respects prefers-reduced-motion (renders a
// still frame), and pauses when scrolled off-screen to save battery.
// ============================================================
import React, { useRef, useEffect } from "react";

export default function SnowScene({ height = 210, word = "DRIFT", tagline = "ON DEMAND", radius = 22, style = {} }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current, cv = canvasRef.current;
    if (!wrap || !cv) return;
    const ctx = cv.getContext("2d");
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, H = 0, raf = 0, t0 = performance.now(), running = true;

    const size = () => {
      W = wrap.clientWidth; H = wrap.clientHeight;
      cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    };
    size();
    const onResize = () => size();
    window.addEventListener("resize", onResize);

    // ambient falling snow
    const amb = [];
    const seedAmb = () => { amb.length = 0; for (let i = 0; i < Math.round(W / 10); i++) amb.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 2 + 0.6, vy: 0.25 + Math.random() * 0.5, vx: -0.12 - Math.random() * 0.2, o: 0.3 + Math.random() * 0.5 }); };
    seedAmb();
    let spray = [];

    // truck geometry: drives in from left, settles at ~62% over driveMs
    const driveMs = 3800, settleX = 0.60;
    const easeOut = (x) => 1 - Math.pow(1 - x, 3);
    const truckW = () => Math.min(130, W * 0.32);

    const drawBg = () => {
      let g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#15241C"); g.addColorStop(1, "#2F6E57");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#1E3E31"; ctx.beginPath(); ctx.moveTo(0, H * 0.45);
      ctx.quadraticCurveTo(W * 0.3, H * 0.32, W * 0.6, H * 0.44); ctx.quadraticCurveTo(W * 0.85, H * 0.52, W, H * 0.4);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
      ctx.fillStyle = "#122E22";
      const tree = (x, y, s) => { ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x - s * 0.6, y); ctx.lineTo(x + s * 0.6, y); ctx.closePath(); ctx.moveTo(x, y - s * 0.5); ctx.lineTo(x - s * 0.75, y + s * 0.4); ctx.lineTo(x + s * 0.75, y + s * 0.4); ctx.closePath(); ctx.fill(); };
      tree(W * 0.1, H * 0.5, 26); tree(W * 0.17, H * 0.52, 20); tree(W * 0.86, H * 0.5, 28); tree(W * 0.93, H * 0.53, 22); tree(W * 0.78, H * 0.52, 18);
      ctx.fillStyle = "#DCE6E8"; ctx.beginPath(); ctx.moveTo(0, H * 0.62);
      ctx.quadraticCurveTo(W * 0.3, H * 0.56, W * 0.6, H * 0.63); ctx.quadraticCurveTo(W * 0.85, H * 0.68, W, H * 0.6);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
      ctx.fillStyle = "#F2F8F9"; ctx.beginPath(); ctx.moveTo(0, H * 0.74);
      ctx.quadraticCurveTo(W * 0.4, H * 0.69, W * 0.7, H * 0.75); ctx.quadraticCurveTo(W * 0.88, H * 0.79, W, H * 0.73);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
    };

    const drawTruck = (x, y, s) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s / 170, s / 170);
      ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 6;
      // beam
      ctx.shadowColor = "transparent";
      let bm = ctx.createRadialGradient(205, 35, 0, 205, 35, 60); bm.addColorStop(0, "rgba(255,244,214,.5)"); bm.addColorStop(1, "rgba(255,244,214,0)");
      ctx.fillStyle = bm; ctx.beginPath(); ctx.moveTo(140, 34); ctx.lineTo(210, 14); ctx.lineTo(210, 56); ctx.closePath(); ctx.fill();
      // body
      let bg = ctx.createLinearGradient(0, 30, 0, 52); bg.addColorStop(0, "#4A6284"); bg.addColorStop(1, "#24324A");
      ctx.fillStyle = bg;
      ctx.fillRect(8, 30, 72, 22);
      ctx.beginPath(); ctx.moveTo(80, 52); ctx.lineTo(80, 20); ctx.quadraticCurveTo(80, 12, 88, 12); ctx.lineTo(110, 12); ctx.quadraticCurveTo(116, 12, 119, 18); ctx.lineTo(126, 30); ctx.lineTo(138, 30); ctx.quadraticCurveTo(142, 30, 142, 34); ctx.lineTo(142, 52); ctx.closePath(); ctx.fill();
      // window
      ctx.fillStyle = "rgba(156,195,234,.55)"; ctx.beginPath(); ctx.moveTo(88, 16); ctx.lineTo(108, 16); ctx.quadraticCurveTo(112, 16, 114, 20); ctx.lineTo(119, 30); ctx.lineTo(88, 30); ctx.closePath(); ctx.fill();
      // beacon
      ctx.fillStyle = "#FFB020"; ctx.fillRect(95, 7, 12, 5);
      ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.arc(101, 7, 9, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
      // headlight
      ctx.fillStyle = "#FFF4D6"; ctx.fillRect(137, 33, 5, 4);
      // blade
      let bl = ctx.createLinearGradient(146, 0, 168, 0); bl.addColorStop(0, "#B8760A"); bl.addColorStop(0.55, "#FFB020"); bl.addColorStop(1, "#FFD166");
      ctx.fillStyle = bl; ctx.beginPath(); ctx.moveTo(150, 24); ctx.quadraticCurveTo(168, 40, 158, 66); ctx.lineTo(150, 66); ctx.quadraticCurveTo(155, 44, 146, 28); ctx.closePath(); ctx.fill();
      // wheels
      [36, 112].forEach((cx) => { ctx.fillStyle = "#0A0D13"; ctx.beginPath(); ctx.arc(cx, 56, 11, 0, 7); ctx.fill(); ctx.strokeStyle = "#3A4658"; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = "#5D6E86"; ctx.beginPath(); ctx.arc(cx, 56, 4, 0, 7); ctx.fill(); });
      ctx.restore();
    };

    const frame = (now) => {
      if (!running) return;
      const el = now - t0;
      const tw = truckW();
      const p = Math.min(1, el / driveMs);
      const tx = (-tw) + easeOut(p) * (W * settleX + tw);   // left edge of truck
      const ty = H - 60 - tw * 0.30;                          // baseline
      const bladeX = tx + tw * 0.96, bladeY = ty + tw * 0.16;
      const moving = p < 1;

      drawBg();
      // ambient
      ctx.fillStyle = "#EAF0F2";
      amb.forEach((f) => { f.x += f.vx; f.y += f.vy; if (f.y > H) { f.y = -4; f.x = Math.random() * W; } if (f.x < -4) f.x = W; ctx.globalAlpha = f.o; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill(); });
      ctx.globalAlpha = 1;
      // emit spray while moving (and a light trickle after)
      const rate = moving ? 3 : 0;
      for (let i = 0; i < rate; i++) spray.push({ x: bladeX, y: bladeY + (Math.random() * 10 - 5), vx: 1.2 + Math.random() * 2.2, vy: -2.2 - Math.random() * 2.4, g: 0.12 + Math.random() * 0.06, r: Math.random() * 2.6 + 1, o: 0.95, life: 1 });
      ctx.fillStyle = "#ffffff";
      spray.forEach((s) => { s.x += s.vx; s.y += s.vy; s.vy += s.g; s.vx *= 0.99; s.life -= 0.012; s.o = Math.max(0, s.life); ctx.globalAlpha = s.o; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill(); });
      ctx.globalAlpha = 1;
      spray = spray.filter((s) => s.life > 0 && s.y < H + 6);

      drawTruck(tx, ty, tw);
      raf = requestAnimationFrame(frame);
    };

    if (reduce) {
      // still frame: truck parked, a little settled spray, no loop
      const tw = truckW(); drawBg();
      drawTruck((-tw) + (W * settleX + tw), H - 60 - tw * 0.30, tw);
    } else {
      raf = requestAnimationFrame(frame);
    }

    // pause when scrolled off-screen
    let io;
    if ("IntersectionObserver" in window && !reduce) {
      io = new IntersectionObserver((ents) => {
        ents.forEach((e) => {
          if (e.isIntersecting && !running) { running = true; t0 = performance.now(); raf = requestAnimationFrame(frame); }
          else if (!e.isIntersecting && running) { running = false; cancelAnimationFrame(raf); }
        });
      }, { threshold: 0.05 });
      io.observe(wrap);
    }

    return () => { running = false; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); if (io) io.disconnect(); };
  }, []);

  return (
    <div ref={wrapRef} style={{ position: "relative", height, borderRadius: radius, overflow: "hidden", ...style }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
      {word && (
        <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, pointerEvents: "none" }}>
          {/* scrim so the wordmark reads cleanly over bright snow */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 96,
            background: "linear-gradient(180deg, rgba(10,22,16,0) 0%, rgba(10,22,16,.55) 100%)" }} />
          <div style={{ position: "relative", textAlign: "center", lineHeight: 0.92, paddingBottom: 12 }}>
            <div style={{ font: '900 clamp(30px,8vw,46px) "Big Shoulders Display", Impact, sans-serif', letterSpacing: 2,
              color: "#FFB020", textShadow: "0 2px 12px rgba(0,0,0,.7)", textTransform: "uppercase" }}>{word}</div>
            {tagline && (
              <div style={{ font: '800 clamp(12px,3.2vw,16px) "Big Shoulders Display", Impact, sans-serif', letterSpacing: 7,
                color: "#FFFFFF", textShadow: "0 2px 8px rgba(0,0,0,.85)", textTransform: "uppercase", marginTop: 3 }}>{tagline}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
