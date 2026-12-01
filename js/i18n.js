// English / Russian, same pairs as CatsUI.Tr. Pixellari has no Ё, and the source strings avoid it.

let russian = false;

export function setRussian(value) {
  russian = value;
}

export function isRussian() {
  return russian;
}

export function detectRussian() {
  const tg = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
  const code = (tg || navigator.language || '').toLowerCase();
  return code.startsWith('ru') || code.startsWith('uk') || code.startsWith('be');
}

export function tr(en, ru) {
  return russian ? ru : en;
}

export function formatNumber(value) {
  return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function praise(lines, combo) {
  if (lines >= 5) return tr('Meowgnificent!', 'Мяуколепно!');
  if (lines === 4) return tr('Purrfect!', 'Мурфектно!');
  if (lines === 3) return tr('Great!', 'Отлично!');
  if (lines === 2) return tr('Nice!', 'Класс!');
  if (combo >= 3) return tr('On fire!', 'Жара!');
  return null;
}
