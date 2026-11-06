// Пиксельные иконки интерфейса (PixelLab). В разметке — <img class="px" :src="ICON.coin">.
const urls = import.meta.glob<string>(['../assets/ui/*.png', '../assets/art/{extractor,shop,bed,hive-1}.png'], { eager: true, import: 'default' })
const ui = (name: string) => urls[`../assets/ui/${name}.png`]!
const art = (name: string) => urls[`../assets/art/${name}.png`]!

export const ICON = {
  coin: ui('coin'), nectar: ui('nectar'), honey: ui('honey'), bee: ui('bee'), water: ui('water'), comb: ui('comb'),
  lock: ui('lock'), sound: ui('sound'), speaker: ui('speaker'), reset: ui('reset'),
  flower: art('bed'), hive: art('hive-1'), extractor: art('extractor'), shop: art('shop'),
}
