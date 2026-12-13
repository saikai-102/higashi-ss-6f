import {products,zones,productRow,yen} from './catalog.js';
const find = selector => document.querySelector(selector);
const sum = items => items.reduce((total,item)=>total+item.price*item.count,0);
find('#total').innerHTML = `${products.length}品目の商品代 <b>${yen(sum(products))}</b>`;
const groups = {};
for (const [id,zone] of Object.entries(zones)) {
  const items = products.filter(item=>item.zone===id);
  const group = document.createElement('details');
  group.innerHTML = `<summary>${zone.name}<span>${yen(sum(items))}</span></summary>`;
  group.append(...items.map(productRow));
  find('#list').append(group);
  groups[id] = group;
}
const targets = {studio:['meeting'], meeting:['meeting','screen'], storage:['storage','screen'], west:['counter','tatami']};
const buttons = [...document.querySelectorAll('[data-view]')];
function select(view) {
  const active = buttons.find(button=>button.dataset.view===view) || buttons[0];
  const key = active.dataset.view;
  for (const button of buttons) button.setAttribute('aria-pressed',button===active);
  find('#expand').href = find('#main').src = `views/shop-${key}.webp`;
  find('#main').alt = `既製品プラン・${active.textContent}`;
  for (const [id,group] of Object.entries(groups)) group.open = targets[key].includes(id);
  find('nav a').href = `walk.html?p=E#${key==='west'?'west':key==='studio'?'entry':'desk'}`;
  history.replaceState(null,'',`?view=${key}`);
}
buttons.forEach(button=>button.onclick=()=>select(button.dataset.view));
select(new URLSearchParams(location.search).get('view'));
const dialog = find('dialog');
find('#close').onclick = () => dialog.close();
let tour;
find('#tour').onclick = async () => {
  dialog.showModal();
  try {
    tour ??= import('./tour.js').then(module => module.createTour(find('canvas')));
    const display = await tour;
    if (dialog.open) await display('views/shop-pano.webp');
    find('#status').textContent = 'ドラッグ・矢印キーで見回す';
  } catch {
    tour = null;
    find('#status').innerHTML = '<a href="views/shop-pano.webp">展開画像を見る ↗</a>';
    find('#status').style.pointerEvents = 'auto';
  }
};
