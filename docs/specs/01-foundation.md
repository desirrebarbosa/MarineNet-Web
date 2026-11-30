# 01 · Design system and app shell

Branch `spec/01-foundation`, based on `specs`. Replaces the untyped skeleton in `webapp/frontend` with a TypeScript app that has the tokens, base styles, shared components, header, footer and hash routing. Each page is a placeholder that later specs fill in.

## Stack

- Vite 7, React 19, TypeScript (strict). Keep `@vitejs/plugin-react`.
- Vitest + @testing-library/react + jsdom as dev dependencies.
- `package.json` scripts: `dev`, `build` (`tsc -b && vite build`), `preview`, `typecheck` (`tsc -b --noEmit` or `tsc --noEmit -p .`), `test` (`vitest run`).
- `vite.config.ts`: `base` comes from `process.env.VITE_BASE ?? '/'` (Pages sets `/MarineNet-Web/`). Vitest config lives in the same file (`test: { environment: 'jsdom' }`).
- `index.html`: `<title>MarineNet</title>`, meta description, `theme-color` `#F2F6F7`, Google Fonts link for `Atkinson Hyperlegible Next` (400, 500, 600, 700, 800) and `Atkinson Hyperlegible Mono` (400, 500, 600) with `display=swap`, and a favicon: the brand mark as `public/favicon.svg`.
- Delete `src/App.jsx` and `src/main.jsx`.

## Tokens (`src/styles/tokens.css`)

Copy these exactly from the design (`:root` block):

```
--ink #0C2233   --ink-2 #4A6072   --page #F2F6F7   --paper #FFFFFF   --mist #E5EDF0   --rule #D2DEE2
--tide #0B6F80  --tide-strong #08596A  --tide-soft #D8ECEF  --on-tide #FFFFFF
--abyss #071A2A --abyss-2 #0E2A3F  --abyss-rule #1E3D55  --abyss-ink #D9EEF3  --abyss-ink-2 #8FB0BF
--glow #45D8E5  --coral #E0583F  --coral-text #B23B25  --coral-soft #FBE6E1
--sans "Atkinson Hyperlegible Next", "Segoe UI", system-ui, sans-serif
--mono "Atkinson Hyperlegible Mono", ui-monospace, "Cascadia Mono", Menlo, monospace
--r-s 6px  --r-m 12px  --r-l 18px
--ease-out cubic-bezier(0.23, 1, 0.32, 1)
```

`color-scheme: light`. There is no dark theme.

**Surfaces are solid blocks.** Do not use 1px borders or hairline dividers anywhere. Separate things with fills (`--paper` on `--page`, `--mist` tints), spacing and radius. The only outlines allowed are the keyboard focus ring and the selected-thumbnail outline.

## Base styles (`src/styles/base.css`)

From the design: body 17px / 1.55, `--page` background, `--ink` text, `font-variant-numeric: tabular-nums`. Heading sizes, `text-wrap: balance`. `::selection` in `--tide-soft`. `:focus-visible` 3px `--coral` outline with 2px offset. Themed scrollbar (`scrollbar-color`). `.wrap` max 1240px with side padding `max(16px, env(safe-area-inset-left))` (32px from 720px). A `prefers-reduced-motion: reduce` block that removes transitions and animations. Spinners and skeleton shimmer may stay, slower.

## Shared components (`src/components/`)

All typed, no default exports for components other than pages.

- `Brand.tsx`: the mark (corner brackets + fish, SVG copied from the design header) and the "Marine**Net**" wordmark. Links to `#home`.
- `Header.tsx`: sticky (`top: env(safe-area-inset-top)`), translucent `--page` with backdrop blur, Brand on the left, nav on the right: Home, Predict, Performance, About. The current page has `aria-current="page"` and the dark pill style. Nav pills and buttons use `border-radius: 24px; corner-shape: squircle`.
- `Footer.tsx`: `--mist` band, "CMSC 199.2 · University of the Philippines Tacloban" and "MarineNet".
- `Button.tsx`: `variant: 'primary' | 'ghost'`, `size: 'm' | 's'`, renders `<a>` when given `href`, else `<button type="button">`. `:active` scale 0.97, 120ms.
- `Segmented.tsx`: a generic segmented control `{options: {value,label,disabled?}[], value, onChange, ariaLabel}` with `role="group"` and `aria-pressed` buttons, as in the design (`.seg`). Wraps to a 2-column grid under 560px.
- `Switch.tsx`: the toggle from the design (`.switch`), a real `<input type="checkbox">` with a `<label>`.
- `RangeField.tsx`: label + `<output>` + `<input type="range">`, filled track via a `--p` custom property, formatted value from a `format` prop.

## Classes (`src/lib/classes.ts`)

```ts
export const CLASSES = ['machine','shrimp','crab','squat-lobster','sea-spider','fish','shark','ray','squid','octopus',
  'coral/sea-anemone','jellyfish','comb-jelly','sea-cucumber','urchin','starfish','crinoid','ragworm','tunicate','sponge'] as const;
export const CLASS_COLORS = ['#B8C4CC','#FF8A7A','#FF6B4A','#FFB067','#F5D76E','#7FE3F0','#6FA8FF','#9C8CFF','#E58CFF','#FF7FBF',
  '#FF5C8A','#B6F0FF','#7CFFC4','#C9A27A','#D4FF6A','#FFD24A','#A8E06E','#FFA3D1','#8EF0E0','#F2C9A0'] as const;
export const BACKGROUND = 255;   // class-map value for background in every PNG the site reads
```

The order matches `JODD_CLASSES` in the MarineNet repo (`src/config.py`). The backend also sends its own class names; spec 05 warns in the console if they differ.

## Routing (`src/lib/router.ts`, `App.tsx`)

- `useHashRoute(): Route` where `Route = 'home' | 'predict' | 'performance' | 'about'`. Unknown or empty hash → `home`. Listens to `hashchange`. Scrolls to the top on change.
- `App.tsx` renders Header, the current page inside `<main>`, and Footer. Pages are `React.lazy` imports of `pages/Home.tsx`, `pages/Predict/index.tsx`, `pages/Performance.tsx`, `pages/About.tsx`, with a quiet fallback (no spinner flash under 200ms).
- Each page sets `document.title` to `"<Page> · MarineNet"` (Home: `"MarineNet"`).
- Placeholder pages show the page heading from the design and one line saying the page is coming.

## Tests

- `router.test.ts`: hash → route mapping, unknown hash → home.
- `Header.test.tsx`: the active link has `aria-current="page"`.
- `classes.test.ts`: 20 classes, 20 colors, all colors valid hex.

## Acceptance criteria

1. `npm ci && npm run typecheck && npm run test && npm run build` pass in `webapp/frontend`.
2. `npm run dev` shows the header, footer and four placeholder pages. Switching via the nav updates the hash, the active pill and the tab title.
3. Tokens and component styles match the design (compare side by side with `design/marinenet-design.html`). No 1px borders.
4. At 400px wide nothing scrolls horizontally, and the nav wraps.
5. Keyboard: every control is reachable and shows the coral focus ring.
6. No JavaScript files remain in `src/` (all `.ts`/`.tsx`).
