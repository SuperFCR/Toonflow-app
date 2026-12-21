// C2D: a host can keep the studio mounted while it is hidden (the Studio's right-pane 3D tab keeps an open board
// while another tab is shown or the pane is collapsed: visibility hidden, or display none). The studio's window and
// document keydown handlers then leave the page's keys alone. Keyup handlers stay as they are: they only release keys
// whose keydown the studio took, so a key held while the studio was hidden is never left pressed.

/** True when the studio holding `node` (or `node` itself outside a studio) is not on the page or not visible. */
export function studioHidden(node: Element | null | undefined): boolean {
  const root = node?.closest(".sceneStudio") ?? node;
  return !root?.isConnected || !root.checkVisibility({ visibilityProperty: true });
}
