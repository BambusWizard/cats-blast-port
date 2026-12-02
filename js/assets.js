import { SKINS, PART_FILE } from './skins.js';

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const finish = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 8000);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function tintMultiply(img, rgb) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, canvas.width, canvas.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = (d[i] * rgb[0]) | 0;
    d[i + 1] = (d[i + 1] * rgb[1]) | 0;
    d[i + 2] = (d[i + 2] * rgb[2]) | 0;
  }
  g.putImageData(data, 0, 0);
  return canvas;
}

function tintSolid(img, color) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

// 'google' is Material Symbols Rounded, filled (Apache-2.0). 'pixel' is assets/ui.
export const UI_SET = 'google';

export async function loadAssets() {
  const images = {};
  const icons = {};
  const jobs = [];
  const uiDir = UI_SET === 'google' ? 'assets/ui/google' : 'assets/ui';
  SKINS.forEach((skin, skinIndex) => {
    PART_FILE.forEach((file, part) => {
      jobs.push(
        loadImage(`assets/cats/${skin.id}/${file}.png`).then((img) => {
          if (img) images[`${skinIndex}:${part}`] = img;
        }),
      );
    });
  });
  for (const name of ['gear', 'close', 'chevron', 'sound', 'music', 'vibrate', 'crown', 'flame', 'reward']) {
    jobs.push(loadImage(`${uiDir}/${name}.png`).then((img) => {
      if (img) icons[name] = img;
    }));
  }
  await Promise.all(jobs);

  const grey = {};
  const dim = {};
  for (const key of Object.keys(images)) {
    grey[key] = tintMultiply(images[key], [0.42, 0.42, 0.52]);
    dim[key] = tintMultiply(images[key], [0.45, 0.45, 0.55]);
  }
  const tinted = {};
  function icon(name, color) {
    const img = icons[name];
    if (!img) return null;
    if (name === 'reward') return img;
    const id = `${name}:${color}`;
    if (!tinted[id]) tinted[id] = tintSolid(img, color);
    return tinted[id];
  }
  return { images, grey, dim, icon, smoothIcons: UI_SET === 'google' };
}
