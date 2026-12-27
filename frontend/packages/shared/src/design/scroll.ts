/** The element that scrolls the page: the shell's <main>, or the document outside the shell. */
export function pageScroller(): Element {
  return document.getElementById('main-content') ?? document.scrollingElement ?? document.documentElement;
}
