// Drawn stand-ins for job photos, so the sample has something to show before anyone takes a real one.
export function samplePhoto(phase, seed = 0) {
  const wall = ["#8FA3AD", "#B8A48C", "#7F9184"][seed % 3], door = ["#F1EEE6", "#E9E3D6", "#DAD5C8"][seed % 3], done = phase === "after";
  const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#C9D3DA"/><path d="M0 130L60 96L120 122L200 88L290 120L400 92V180H0Z" fill="#9FB0AC"/>
<rect x="110" y="86" width="190" height="96" fill="${wall}"/><path d="M96 90L205 38L314 90Z" fill="#F7F8F8"/><path d="M96 90H314V97H96Z" fill="#DDE3E6"/><rect x="190" y="112" width="92" height="70" fill="${door}"/><path d="M190 129H282M190 146H282M190 163H282" stroke="#B9B4A8" stroke-width="2"/><rect x="128" y="112" width="38" height="32" fill="#F6DFA4"/><path d="M147 112V144M128 128H166" stroke="#fff" stroke-width="3"/>
<path d="M0 178H400V300H0Z" fill="#F4F7F9"/>${done ? `<path d="M190 181H284L352 300H92Z" fill="#6B7277"/><path d="M190 181L92 300H40L176 181Z" fill="#fff"/><path d="M284 181L352 300H396L300 181Z" fill="#fff"/><path d="M176 181L40 300" stroke="#CBD5DB" stroke-width="4"/><path d="M205 200L150 300M240 200L236 300M268 200L306 300" stroke="#7D858A" stroke-width="3"/>`
    : `<path d="M190 181H284L352 300H92Z" fill="#E6ECF0"/><path d="M120 262Q210 236 330 268" stroke="#D3DCE2" stroke-width="6" fill="none"/><path d="M160 218Q230 202 302 222" stroke="#D3DCE2" stroke-width="5" fill="none"/>`}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(s)}`;
}
