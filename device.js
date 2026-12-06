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

/** Empties the pictures and canvases behind everything in `roots` once the graphics card has its own copy, which is all
    that's drawn from. Only for things whose pictures never change and that only this renderer draws. */
export function letGo(renderer, roots) {
  const textures = new Set();
  for (const root of roots) root.traverse(o => {
    for (const m of [].concat(o.material ?? [])) for (const t of Object.values(m)) if (t?.isTexture && !t.isRenderTargetTexture && (t.image?.getContext || t.image?.close)) textures.add(t);
  });
  for (const t of textures) renderer.initTexture(t);
  for (const { image } of textures) if (image.getContext) image.width = image.height = 0; else image.close();
  // should the graphics card ever lose them, only loading the page again brings them back
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
}
