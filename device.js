/* Phones and tablets close a page that asks for too much memory, so they get smaller textures, shadows and reflections.
   Add ?light=1 (or ?light=0) to the address to try either on any computer. */

const asked = new URLSearchParams(location.search).get('light');
export const LIGHT = asked != null ? asked !== '0'
  : matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600 || navigator.deviceMemory <= 4;

/** `source` (a canvas or an image), no bigger than `most` pixels either way. A canvas that gets replaced is emptied at
    once: iPhones count every canvas still holding pixels. */
export function fit(source, most) {
  const k = most / Math.max(source.width, source.height);
  if (!(k < 1)) return source;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * k)); c.height = Math.max(1, Math.round(source.height * k));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  if (source.getContext) source.width = source.height = 0;
  else source.close?.();
  return c;
}
