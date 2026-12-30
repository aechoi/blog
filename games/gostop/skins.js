// The table's look: three choices, each drawn by table.css from an attribute on the page.
//   table  the surface                    data-table
//   cloth  a blanket laid over it, or none data-cloth
//   cards  backs, deck, frame round faces  data-cards
// The dealer picks for everyone (the host sends it to each screen); it's saved for the
// next game you start.
export const SKIN_PARTS = {
  table: [
    { name: "felt", label: "Green felt" },
    { name: "wood", label: "Wooden table" },
    { name: "floor", label: "Heated floor", ko: "장판" },
  ],
  cloth: [
    { name: "none", label: "No blanket" },
    { name: "army", label: "Army blanket", ko: "군용 담요" },
    { name: "jogakbo", label: "Patchwork", ko: "조각보" },
    { name: "nubi", label: "Quilted", ko: "누비" },
    { name: "saekdong", label: "Rainbow stripes", ko: "색동" },
  ],
  cards: [
    { name: "red", label: "Red" },
    { name: "navy", label: "Navy" },
    { name: "jade", label: "Jade" },
    { name: "black", label: "Black & gold" },
    { name: "green", label: "Pine green" },
  ],
};
export const DEFAULT_SKIN = { table: "wood", cloth: "army", cards: "red" };     // a family table
// the single looks of earlier versions, as the three choices
const OLD = {
  felt: { table: "felt", cloth: "none", cards: "red" },
  blanket: { table: "wood", cloth: "army", cards: "navy" },
  quilt: { table: "wood", cloth: "jogakbo", cards: "jade" },
  wood: { table: "wood", cloth: "none", cards: "black" },
  floor: { table: "floor", cloth: "none", cards: "green" },
};
// any look (an object, its JSON, an old name, or a part of one) as a whole, valid one
export function readSkin(v, base = DEFAULT_SKIN) {
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = OLD[v]; } }
  const out = { ...base };
  if (v && typeof v === "object")
    for (const k of Object.keys(SKIN_PARTS)) if (SKIN_PARTS[k].some(x => x.name === v[k])) out[k] = v[k];
  return out;
}
export const savedSkin = () => { try { return readSkin(localStorage.getItem("gs-skin")); } catch { return { ...DEFAULT_SKIN }; } };
export const saveSkin = (s) => { try { localStorage.setItem("gs-skin", JSON.stringify(s)); } catch { /* private mode */ } };
