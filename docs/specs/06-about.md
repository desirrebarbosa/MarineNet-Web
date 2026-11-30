# 06 · About

Branch `spec/06-about`, based on `spec/01-foundation`. Fills `src/pages/About.tsx` (+ `About.css`) and `src/content/abstract.ts`.

## Content

- H1 "About".
- H2 "Abstract".
- The abstract: one or more paragraphs from `src/content/abstract.ts`:

```ts
export const ABSTRACT: { paragraphs: string[]; isPlaceholder: boolean } = {
  isPlaceholder: true,
  paragraphs: [
    'The abstract from the manuscript goes here, as one or two paragraphs. It should state the problem (finding and delineating organisms in deep-sea imagery), the approach (one network that does object detection and semantic segmentation together), the dataset (JODD-Seg, 20 classes), and the headline results on JODD-Seg, RUOD and SUIM.',
  ],
};
```

- While `isPlaceholder` is true, show the coral "replace with manuscript text" pill beside the H2, as in the design. When the author pastes the real abstract and sets it to false, the pill disappears and nothing else needs to change.
- No references section.

Layout: prose column, max 760px, abstract text 1.12rem / 1.65.

## Acceptance criteria

1. Matches the About view of the design.
2. Unit test: the pill renders only when `isPlaceholder` is true, and multiple paragraphs render as multiple `<p>`.
3. Typecheck, tests and build pass.
