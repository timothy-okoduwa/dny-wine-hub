# Open Runde Font Files

Place the **Open Runde** font files you provide in this directory so both `apps/till` (Electron) and `apps/dashboard` (Next.js PWA) can bundle them via `@font-face`.

Expected filenames (adjust CSS paths if your filenames differ):
- `OpenRunde-Regular.woff2` (weight 400)
- `OpenRunde-Medium.woff2` (weight 500)
- `OpenRunde-Semibold.woff2` (weight 600)
- `OpenRunde-Bold.woff2` (weight 700)

`.otf` or `.ttf` files also work — just copy them here and let me know, and I will wire up the exact `@font-face` rules for both apps.
