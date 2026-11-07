// Пиксельные иконки интерфейса (PixelLab). В разметке — <img class="pixel-img" :src="ICON.coin">.
const urls = import.meta.glob<string>(['./ui/*.png', './art/{extractor,shop,patch-clover-1,patch-lavender-1,patch-buckwheat-1,hive-1}.png'], { eager: true, import: 'default' })
const ui = (name: string) => urls[`./ui/${name}.png`]!
const art = (name: string) => urls[`./art/${name}.png`]!

export const ICON = {
  coin: ui('coin'), nectar: ui('nectar'), honey: ui('honey'), bee: ui('bee'), water: ui('water'), comb: ui('comb'),
  lock: ui('lock'), sound: ui('sound'), speaker: ui('speaker'), reset: ui('reset'),
  flower: art('patch-clover-1'), hive: art('hive-1'), extractor: art('extractor'), shop: art('shop'),
}

export const FLOWER_ICON = {
  clover: art('patch-clover-1'), lavender: art('patch-lavender-1'), buckwheat: art('patch-buckwheat-1'),
}
