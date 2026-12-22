"use client";

import { useEffect, useState } from "react";

const START = "alone.";
const END = "together.";

/** Maya changes the last word. Rendered finished first, so it reads correctly without JavaScript. */
export function Headline() {
  const [word, setWord] = useState(END);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frames: [number, string, boolean][] = [[0, START, false], [900, START, true]];
    let time = 1300;
    for (let length = START.length - 1; length >= 0; length--) frames.push([(time += 60), START.slice(0, length), true]);
    time += 250;
    for (let length = 1; length <= END.length; length++) frames.push([(time += 85), END.slice(0, length), true]);
    frames.push([time + 900, END, false]);
    const timers = frames.map(([at, text, on]) => setTimeout(() => { setWord(text); setEditing(on); }, at));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <h1 aria-label="Write it together." className="headline font-serif text-[clamp(3.6rem,8.4vw,7rem)] font-semibold leading-[0.98] tracking-[-0.035em]">
      <span aria-hidden>
        Write it
        <br />
        {word}
        <span className={`remote-cursor ${editing ? "" : "opacity-0"}`} data-name="Maya" style={{ "--cursor": "#8b2f5c" } as React.CSSProperties} />
        {"​"}
      </span>
    </h1>
  );
}
