export interface DocController {
  title: string;
  /** Called whenever new words (pages) were added to the DOM. */
  onWords: (() => void) | null;
  hasText(): boolean;
  dispose(): void;
}
