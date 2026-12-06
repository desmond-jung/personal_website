// Run this in the browser's console on the site (add ?light=1 to the address). It saves the site's own Formula 1 car and
// Fury as f1.glb and fury.glb, for the small ones on the shelf. Put them next to room.py.
const T = await import('three'), { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
const { buildCar } = await import('./car.js'), { buildFury } = await import('./fury.js');
const mat = (o = {}) => new T.MeshStandardMaterial(Object.fromEntries(['color', 'map', 'roughness', 'metalness', 'side', 'transparent', 'opacity', 'alphaTest'].filter(k => o[k] !== undefined).map(k => [k, o[k]])));
for (const [name, body] of [['f1', buildCar({ mat }).body], ['fury', buildFury({ mat, envMap: null, uWords: { value: new T.Vector2(0, 1) } }).craft]]) {
  const glb = await new GLTFExporter().parseAsync(body, { binary: true, maxTextureSize: 1024 });
  Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([glb])), download: `${name}.glb` }).click();
}
