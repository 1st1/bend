// Reveal a row within its list without scrolling the window or its ancestors.
export function revealRow(list: HTMLElement, row: Element) {
  const bounds = list.getBoundingClientRect(),
    item = row.getBoundingClientRect();
  if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
  else if (item.bottom > bounds.bottom)
    list.scrollTop += item.bottom - bounds.bottom;
}
