// Скины: полностью меняют палитру интерфейса. «Север» следует выбору светлой/тёмной темы, у остальных свой режим.
// Сезонные скины (season) добавляют декор: гирлянду, снег, шапку на логотипе
const SKIN_VARS = ['bg', 'side', 'panel', 'card', 'hover', 'line', 'text', 'dim', 'accent', 'soft', 'on-accent'];
const SKINS = {
  north: { name: 'Север', note: 'оригинальный', scheme: 'Northling Midnight', sw: ['#10141f', '#9ebefc', '#1a2132'] },
  sunset: { name: 'Закат', note: 'тёплый, янтарный', mode: 'dark', scheme: 'Закат', sw: ['#1b0d12', '#ffab76', '#2c1822'],
    vars: { bg: '#14090d', side: '#1b0d12', panel: '#22121a', card: '#2c1822', hover: '#3a2030', line: 'rgba(255,214,190,.09)', text: '#ffeee6', dim: '#c9a39a', accent: '#ffab76', soft: 'rgba(255,171,118,.14)', 'on-accent': '#2a1006' } },
  mint: { name: 'Мята', note: 'свежий, зелёный', mode: 'dark', scheme: 'Мята', sw: ['#0f1c1a', '#5eead4', '#17302c'],
    vars: { bg: '#09110f', side: '#0d1816', panel: '#0f1c1a', card: '#152825', hover: '#1d3a35', line: 'rgba(190,255,240,.08)', text: '#e2f7f1', dim: '#90b5ad', accent: '#5eead4', soft: 'rgba(94,234,212,.13)', 'on-accent': '#03211c' } },
  neon: { name: 'Неон', note: 'киберпанк', mode: 'dark', scheme: 'Неон', sw: ['#130d24', '#ff2bd6', '#1f1538'],
    vars: { bg: '#0a0615', side: '#0f0a1f', panel: '#130d24', card: '#1c1336', hover: '#2a1d4d', line: 'rgba(255,120,255,.12)', text: '#f0e8ff', dim: '#a597d0', accent: '#ff4fd8', soft: 'rgba(255,79,216,.14)', 'on-accent': '#1d0319' } },
  lavender: { name: 'Лаванда', note: 'мягкий фиолетовый', mode: 'dark', scheme: 'Лаванда', sw: ['#181426', '#b79cff', '#241d3a'],
    vars: { bg: '#100d1b', side: '#151124', panel: '#181426', card: '#221b38', hover: '#2e2550', line: 'rgba(210,190,255,.09)', text: '#ece6fb', dim: '#a79fc4', accent: '#b79cff', soft: 'rgba(183,156,255,.14)', 'on-accent': '#17093a' } },
  sakura: { name: 'Сакура', note: 'светлый, розовый', mode: 'light', scheme: 'Сакура', sw: ['#fff6f9', '#d6456f', '#ffffff'],
    vars: { bg: '#fbeff3', side: '#f6e3ea', panel: '#fff6f9', card: '#ffffff', hover: '#f9dfe8', line: 'rgba(90,40,60,.12)', text: '#4a3340', dim: '#8a6c79', accent: '#d6456f', soft: 'rgba(214,69,111,.12)', 'on-accent': '#ffffff' } },
  newyear: { name: 'Новый год', note: 'гирлянда, снег и шапка на логотипе', season: true, mode: 'dark', scheme: 'Новый год', sw: ['#0d1c26', '#ff8a80', '#13303d'],
    vars: { bg: '#07131a', side: '#0b1b24', panel: '#0d1c26', card: '#13303d', hover: '#1b4152', line: 'rgba(200,240,255,.11)', text: '#eef8ff', dim: '#9bbccb', accent: '#ff8a80', soft: 'rgba(255,138,128,.15)', 'on-accent': '#2b0705' } },
  halloween: { name: 'Хэллоуин', note: 'тыква и туман', season: true, mode: 'dark', scheme: 'Хэллоуин', sw: ['#1a0f21', '#ff8a1f', '#2a1836'],
    vars: { bg: '#0f0814', side: '#150c1c', panel: '#1a0f21', card: '#26152f', hover: '#36203f', line: 'rgba(255,170,90,.1)', text: '#f6e8d6', dim: '#b9a0a8', accent: '#ff8a1f', soft: 'rgba(255,138,31,.15)', 'on-accent': '#2a1100' } },
};
// Подходит ли сезону новогодний скин: с середины декабря по начало января
const isNewYearSeason = (d = new Date()) => (d.getMonth() === 11 && d.getDate() >= 15) || (d.getMonth() === 0 && d.getDate() <= 10);
