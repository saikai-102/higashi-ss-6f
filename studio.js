const find = selector => document.querySelector(selector);
const choices = [...document.querySelectorAll('[data-finish]')];
const views = [...document.querySelectorAll('[data-view]')];
const names = Object.fromEntries(choices.map(button => [button.dataset.finish, button.textContent]));
const notes = {
  kana: 'ラバーウッドの2枚天板に黒い角柱脚6本。卵型より幅が40cm短く、同じ中心位置なら両端に20cmずつ余裕が生まれます。',
  oak: '窓側のカウンターと木の色を揃え、会議席と畳のスペースにつながりを持たせる案。',
  smoke: '濃い木目で黒い椅子と収納に色を寄せる案。明るい壁とのコントラストが強くなります。',
  stone: '白に近い石目で手元を明るく見せる案。蛍光灯の映り込みは実物のサンプルでも要確認。'
};
const params = new URLSearchParams(location.search);
let view = views.find(button => button.dataset.view === params.get('view'))?.dataset.view || 'studio';
let finish = Object.hasOwn(names, params.get('finish')) ? params.get('finish') : 'kana';
const other = find('select');
const compare = find('#compare');
const slider = find('#slider');
for (const [key, name] of Object.entries(names)) other.add(new Option(name, key));
compare.checked = Object.hasOwn(names, params.get('left'));
other.value = compare.checked ? params.get('left') : finish === 'kana' ? 'oak' : 'kana';
function update() {
  const west = view === 'west';
  const split = !west && compare.checked;
  const image = west ? 'views/west.webp' : `views/${view}-${finish}.webp`;
  find('#main').src = find('#expand').href = image;
  find('#main').alt = west ? '窓側の畳カウンター' : `${views.find(button => button.dataset.view === view).textContent}・${names[finish]}`;
  const kana = finish === 'kana';
  find('h1').textContent = west ? '畳カウンター' : kana ? 'THE TABLE' : '卵型テーブル';
  find('#dimensions').textContent = west ? '西側の窓沿い・4席' : kana ? '幅 200 × 奥行 120 × 高さ 約71 cm' : '幅 240 × 奥行 130 × 高さ 72.5 cm';
  find('#note').textContent = west ? '窓に向かって一人で作業できる席。座面の下は引き出し収納にしています。' : notes[finish];
  find('#choices').hidden = find('#comparison').hidden = west;
  for (const button of choices) button.setAttribute('aria-pressed', button.dataset.finish === finish);
  for (const button of views) button.setAttribute('aria-pressed', button.dataset.view === view);
  for (const element of document.querySelectorAll('#other,#slider,#divider,#left,#labels')) element.hidden = !split;
  for (const option of other.options) option.disabled = option.value === finish;
  if (other.value === finish) other.value = finish === 'oak' ? 'smoke' : 'oak';
  const query = new URLSearchParams({view, finish});
  find('#product').hidden = west || !(kana || (split && other.value === 'kana'));
  find('nav a').textContent = kana ? '卵型案の3D ↗' : '3Dで歩く ↗';
  find('nav a').href = `walk.html?p=E&finish=${kana ? 'oak' : finish}#${west ? 'window' : view === 'studio' ? 'entry' : 'desk'}`;
  if (split) {
    find('#left').src = `views/${view}-${other.value}.webp`;
    find('#labels span').textContent = names[other.value];
    find('#labels span:last-child').textContent = names[finish];
    query.set('left', other.value);
  }
  history.replaceState(null, '', '?' + query);
}
for (const button of views) button.onclick = () => { view = button.dataset.view; update(); };
for (const button of choices) button.onclick = () => {
  if (other.value === button.dataset.finish) other.value = finish;
  finish = button.dataset.finish;
  update();
};
slider.oninput = () => find('#stage').style.setProperty('--split', slider.value + '%');
compare.onchange = other.onchange = update;
update();

const dialog = find('dialog');
find('#close').onclick = () => dialog.close();
let tour;
let opening = 0;
find('#tour').onclick = async () => {
  const request = ++opening;
  const kana = finish === 'kana';
  const source = kana ? 'views/pano-kana.webp' : 'views/pano.webp';
  const status = find('#status');
  status.textContent = '360°画像を読み込んでいます…';
  status.style.pointerEvents = 'none';
  find('canvas').style.visibility = 'hidden';
  dialog.showModal();
  try {
    tour ??= import('./tour.js?v=kana1').then(module => module.createTour(find('canvas'))).catch(error => { tour = null; throw error; });
    const display = await tour;
    if (!dialog.open || request !== opening) return;
    await display(source);
    if (!dialog.open || request !== opening) return;
    find('canvas').style.visibility = 'visible';
    status.textContent = `${kana ? 'KANADEMONO' : '卵型・オーク'} ／ ドラッグ・矢印キーで見回す`;
  } catch {
    if (request !== opening) return;
    find('#status').innerHTML = `360°表示を読み込めませんでした。<a href="${source}">展開画像を見る ↗</a>`;
    find('#status').style.pointerEvents = 'auto';
  }
};
