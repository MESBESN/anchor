# Anchor — `/wardrobe` Page Deviation

Overrides `design-system/MASTER.md` for `/wardrobe` only.

## Layout Width Override
- **Master**: `--content-max-width: 720px`
- **Wardrobe**: `1120px` via `.shell-main-inner:has(.wardrobe-page)` so the 3D Splat Viewport sits alongside the capture, body profile, and closet controls on desktop without cramping the 3D canvas.

## 3D Viewport & Warm Editorial Chrome
- The WebGL canvas inside `<SplatViewport />` clears to the live computed `--color-surface` token (`#fefaea` in light mode, `#1e1713` in dark mode) rather than pure black or white, keeping the 3D Twin grounded in Anchor's paper/espresso register.
- Camera presets, progress bars, and closet cards use Anchor's standard `--color-*`, `--radius-*`, and `--lip` tokens with zero raw hex values and zero gradients or glow effects.
- Turntable auto-rotation defaults to **off** when `prefers-reduced-motion: reduce` is active.
