/**
 * The manuscript abstract shown on the About page.
 * To publish the real text: replace `paragraphs` and set `isPlaceholder` to false.
 */
export const ABSTRACT: { paragraphs: string[]; isPlaceholder: boolean } = {
  isPlaceholder: true,
  paragraphs: [
    'The abstract from the manuscript goes here, as one or two paragraphs. It should state the problem (finding and delineating organisms in deep-sea imagery), the approach (one network that does object detection and semantic segmentation together), the dataset (JODD-Seg, 20 classes), and the headline results on JODD-Seg, RUOD and SUIM.',
  ],
}
