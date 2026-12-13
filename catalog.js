const ikea = slug => `https://www.ikea.com/jp/ja/p/${slug}/`;
const sanwa = sku => `https://direct.sanwa.co.jp/ItemPage/${sku}`;
export const zones = {
  meeting: {name:'会議テーブル', point:[2.45,2.66,0.77]},
  screen: {name:'画面・カメラ', point:[-0.003,2.68,1.52]},
  storage: {name:'収納', point:[0.16,4.38,0.64]},
  counter: {name:'窓際デスク', point:[6.04,4.6,0.76]},
  tatami: {name:'畳の席', point:[5.4,5.56,0.53]},
  decor: {name:'グリーン・小物', point:[0.92,0.57,1.22]}
};
export const products = [
  ['meeting','KANADEMONO｜THE TABLE','DSK-K04BT-SB-BK・ラバーウッド ナチュラル／黒角柱脚・配線トレー付き。幅200 × 奥行120cm、標準仕上げを指定。',1,140000,'https://kanademono.design/products/dsk-k04bt-bk'],
  ['screen','JAPANNEXT｜65型 4Kモニター','JN-V65U2-M・標準モデル。幅144.5 × 高さ84.2cm。',1,109980,'https://jp.japannext.com/products/jn-v65u2-m'],
  ['screen','サンワダイレクト｜壁掛け金具','100-PL002・VESA 400 × 400mm。壁下地・背面端子・取付ねじは施工前に確認。',1,7480,sanwa('100-PL002')],
  ['screen','サンワサプライ｜会議用Webカメラ','CMS-V52S・マイク内蔵。画面上端への固定とUSB配線経路は要確認。',1,29900,sanwa('CMS-V52S')],
  ['storage','IKEA｜KALLAX 横置き・8マス','703.518.91・ブラックブラウン。横置き幅146.5 × 奥行39 × 高さ76.5cm。',2,10990,ikea('kallax-shelving-unit-black-brown-70351891')],
  ['storage','IKEA｜KALLAX 4マス','503.518.92・ブラックブラウン。幅76.5 × 奥行39 × 高さ76.5cm。',1,6999,ikea('kallax-shelving-unit-black-brown-50351892')],
  ['storage','IKEA｜IKEA PS 鍵付きキャビネット','902.514.52・ホワイト。幅119 × 奥行40 × 高さ63cm。共用の鍵付き収納。',1,12990,ikea('ikea-ps-cabinet-white-90251452')],
  ['counter','IKEA｜LAGKAPTEN 天板','504.608.34・ホワイトステイン オーク調。200 × 60cmを2枚並べて使用。',2,7490,ikea('lagkapten-table-top-white-stained-oak-effect-50460834')],
  ['counter','IKEA｜ADILS 脚','002.179.76・ブラック、高さ70cm。中央の補助脚を含め天板1枚に5本。',10,500,ikea('adils-leg-black-00217976')],
  ['tatami','畳収納ユニット｜ハイタイプ','ナチュラル 15087・60 × 60 × 高さ45cm。座面耐荷重の表示は約100kg／台。',4,11990,'https://store.shopping.yahoo.co.jp/midoriya/ds-sak-tyh-60.html'],
  ['tatami','IKEA｜ÅKERVINDEFLY シートクッション','106.412.43・ダークブルー。奥行37 × 厚さ5cm。畳の上での滑り・固定方法は要確認。',4,1799,ikea('akervindefly-chair-cushion-dark-blue-10641243')],
  ['decor','IKEA｜FEJKA 人工観葉植物','106.152.77・ベンジャミン。高さ170cm、鉢径21cm。',2,7999,ikea('fejka-artificial-potted-plant-in-outdoor-weeping-fig-10615277')],
  ['decor','IKEA｜IKEA 365+ マグ','002.829.43・ホワイト、24cl。',1,299,ikea('ikea-365-mug-white-00282943')]
].map(([zone,name,detail,count,price,url]) => ({zone,name,detail,count,price,url}));
export const yen = value => `¥${value.toLocaleString('ja-JP')}`;
export function productRow(item) {
  const row = document.createElement('a');
  row.className = 'product';
  row.href = item.url;
  row.target = '_blank';
  row.rel = 'noopener noreferrer';
  row.innerHTML = `<strong>${item.name} ↗</strong><small>${item.detail}</small><span>${yen(item.price)} × ${item.count}<b>${yen(item.price * item.count)}</b></span>`;
  return row;
}
