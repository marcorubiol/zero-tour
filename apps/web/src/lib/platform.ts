/**
 * Which keyboard the person has: an Apple one says ⌘ for the command key,
 * every other says Ctrl (the frame's ⌘K listens to both). Read on the
 * client only: a server, or the first paint, has no keyboard to ask and
 * keeps the Apple word until it knows.
 */
export interface PlatformHint {
  userAgentData?: { platform?: string } | null;
  platform?: string;
  userAgent?: string;
}

export function isApplePlatform(nav: PlatformHint | undefined): boolean {
  if (!nav) return true;
  const said = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  if (!said) return true;
  return /mac|iphone|ipad|ipod/i.test(said);
}

/** The field's shortcut, as the person's keyboard writes it. */
export function searchShortcut(apple: boolean): { label: string; aria: string } {
  return apple ? { label: '⌘K', aria: 'Meta+K' } : { label: 'Ctrl K', aria: 'Control+K' };
}
