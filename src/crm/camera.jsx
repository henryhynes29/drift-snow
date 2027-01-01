import React, { useRef } from "react";

// Phone photos are huge, so keep a 1400 px copy.
async function shrink(file) {
  const raw = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(file); });
  if (!raw) return null;
  return new Promise((ok) => { const im = new Image(); im.onerror = () => ok(null); im.onload = () => { const k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, im.width * k); c.height = Math.max(1, im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.82)); }; im.src = raw; });
}
// Opens the phone's camera (or a file picker on a computer) and hands back the pictures.
export function useCamera(onPick) {
  const ref = useRef(null), then = useRef(null);
  const input = <input ref={ref} type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const tag = then.current, files = [...(e.target.files || [])]; e.target.value = ""; const l = (await Promise.all(files.map(shrink))).filter(Boolean).map((url) => ({ url, at: Date.now() })); if (l.length) onPick(l, tag); }} />;
  return [input, (tag) => { then.current = tag; ref.current?.click(); }];
}
