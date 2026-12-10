/* Esquemas de pistas y campos con las medidas reglamentarias (FIFA/IFAB, FIBA, ITF). Solo geometría: nada de modelos. */
/** SVG vertical (largo hacia abajo) de una pista/campo con las medidas reglamentarias; trazos blancos sobre transparente. */
export function courtSvg(kind: "football" | "basketball" | "tennis", line: string, fill: string): string {
  const st = `fill="none" stroke="${line}" stroke-width="@W" stroke-linecap="round" stroke-linejoin="round"`;
  if (kind === "football") {
    const s = st.replace("@W", "0.28");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 70 107"><rect x="-1" y="-1" width="70" height="107" fill="${fill}"/><g transform="translate(68 0) rotate(90)" ${s}>
<rect x="0" y="0" width="105" height="68"/><line x1="52.5" y1="0" x2="52.5" y2="68"/><circle cx="52.5" cy="34" r="9.15"/><circle cx="52.5" cy="34" r="0.4" fill="${line}"/>
<rect x="0" y="13.84" width="16.5" height="40.32"/><rect x="0" y="24.84" width="5.5" height="18.32"/><circle cx="11" cy="34" r="0.4" fill="${line}"/><path d="M16.5 26.688A9.15 9.15 0 0 1 16.5 41.312"/>
<rect x="88.5" y="13.84" width="16.5" height="40.32"/><rect x="99.5" y="24.84" width="5.5" height="18.32"/><circle cx="94" cy="34" r="0.4" fill="${line}"/><path d="M88.5 26.688A9.15 9.15 0 0 0 88.5 41.312"/>
<path d="M0 1A1 1 0 0 0 1 0M104 0A1 1 0 0 0 105 1M105 67A1 1 0 0 0 104 68M1 68A1 1 0 0 0 0 67"/></g></svg>`;
  }
  if (kind === "basketball") {
    const s = st.replace("@W", "0.12");
    const half = `<rect x="0" y="5.05" width="5.8" height="4.9"/><circle cx="5.8" cy="7.5" r="1.8"/><path d="M0 0.9H2.99A6.75 6.75 0 0 1 2.99 14.1H0"/><path d="M1.575 6.25A1.25 1.25 0 0 1 1.575 8.75"/><line x1="1.2" y1="6.6" x2="1.2" y2="8.4"/><circle cx="1.575" cy="7.5" r="0.225"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.6 -0.6 16.2 29.2"><rect x="-0.6" y="-0.6" width="16.2" height="29.2" fill="${fill}"/><g transform="translate(15 0) rotate(90)" ${s}>
<rect x="0" y="0" width="28" height="15"/><line x1="14" y1="0" x2="14" y2="15"/><circle cx="14" cy="7.5" r="1.8"/>${half}<g transform="translate(28 0) scale(-1 1)">${half}</g></g></svg>`;
  }
  const s = st.replace("@W", "0.07");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.8 -0.8 12.57 25.37"><rect x="-0.8" y="-0.8" width="12.57" height="25.37" fill="${fill}"/><g transform="translate(10.97 0) rotate(90)" ${s}>
<rect x="0" y="0" width="23.77" height="10.97"/><line x1="0" y1="1.37" x2="23.77" y2="1.37"/><line x1="0" y1="9.6" x2="23.77" y2="9.6"/><line x1="5.485" y1="1.37" x2="5.485" y2="9.6"/><line x1="18.285" y1="1.37" x2="18.285" y2="9.6"/><line x1="5.485" y1="5.485" x2="18.285" y2="5.485"/><line x1="0" y1="5.485" x2="0.3" y2="5.485"/><line x1="23.77" y1="5.485" x2="23.47" y2="5.485"/><line x1="11.885" y1="-0.9" x2="11.885" y2="11.87" stroke-width="0.14" stroke-dasharray="0.3 0.2"/></g></svg>`;
}
