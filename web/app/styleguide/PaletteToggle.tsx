"use client";

import { useEffect, useState } from "react";

// Flips data-palette on <html> so both candidate palettes can be compared in
// the same layout, with the same content, in one click. Styleguide-only —
// this is a decision aid, not a user-facing theme switcher.

const PALETTES = [
  { id: "rose", label: "Rose" },
  { id: "dune", label: "Dune" },
];

export default function PaletteToggle() {
  const [palette, setPalette] = useState("rose");

  useEffect(() => {
    if (palette === "rose") document.documentElement.removeAttribute("data-palette");
    else document.documentElement.setAttribute("data-palette", palette);
  }, [palette]);

  return (
    <div className="segmented" role="group" aria-label="Palette">
      {PALETTES.map((p) => (
        <button
          key={p.id}
          type="button"
          className="segmented-option"
          aria-pressed={palette === p.id}
          onClick={() => setPalette(p.id)}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}
