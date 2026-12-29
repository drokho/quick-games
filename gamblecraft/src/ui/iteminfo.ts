// "What is this?": a short name + one-liner for any item, shown in a little popup when you tap a slot in a
// menu (Menus.info) and above the HUD hotbar when the selection changes. Built from the item tables where it
// can, with a few hand-written lines for special things.

import { B, block } from '../blocks';
import { itemDef, itemName, isBlockItem, fuelOf } from '../items';
import { WEAR_NAMES } from '../clothesData';
import { BOOSTS, POTION } from '../boosts';
import { Slot } from '../world/world';

const TOOL_KIND: Record<string, string> = {
  pick: 'Pickaxe: digs stone and ore', axe: 'Axe: chops wood fast', shovel: 'Shovel: digs dirt, sand and snow',
  sword: 'Sword: for fighting', hoe: 'Hoe: tap grass or dirt to make farmland', shears: 'Shears: tap a sheep for wool, or take off a saddle',
  bow: 'Bow: hold to pull back, let go to shoot (needs arrows)', shield: 'Shield: blocks most of a blow from the front',
};
const ARMOR_SLOT: Record<string, string> = { head: 'Head', chest: 'Body', legs: 'Legs', feet: 'Feet' };
const BOOST_SAYS: Record<string, string> = {
  speed: 'run faster', gills: 'breathe underwater', jump: 'jump extra high', feather: 'fall softly',
  hearty: '4 golden hearts', tough: 'get hurt less', star: 'you can\'t be hurt', sugar: 'a quick sugar rush',
};

/** More hand-written lines, by item key, added by other modules (rails and carts). */
export const ITEM_LINES: Record<string, string> = {};
/** Hand-written lines for special items, by key. */
function special(id: number): string | null {
  const key = itemDef(id).key;
  const boost = POTION[id];
  if (boost) {
    const b = BOOSTS[boost], t = b.secs >= 60 ? `${Math.round(b.secs / 60)} min` : `${b.secs} s`;
    return `Potion · hold to drink: ${b.name} (${BOOST_SAYS[boost]}) for ${t}`;
  }
  if (key.startsWith('boat_')) return 'Boat · tap water to put it down, tap it to get in, tap Get off to climb out. Hit it 3 times to pick it up';
  if (key.startsWith('paint_')) return 'Paint · tap a side of a block to paint it';
  if (key.startsWith('wallpaper_')) return 'Wallpaper · tap a side of a block to paper it. Tap again to change the pattern';
  const by: Record<string, string> = {
    sparkdust: 'Tap a ring of Diamond Blocks with it to open a portal to the Glimmer Realm',
    glimmer_block: 'Block · a ring of these + Spark Dust makes a Glimmer Realm portal',
    glowcap_bricks: 'Block · a ring of these + a Glowshroom inside makes an Underglow portal',
    glowshroom: 'Plant it inside a ring of Glowcap Bricks to open the Underglow portal',
    glimmer_portal: 'Stand in it to travel to the Glimmer Realm', underglow_portal: 'Stand in it to travel to the Underglow',
    bone: 'Feed it to a wild Pupkin (a puppy) to make friends. Mudlumps drop them',
    saddle: 'Tap a tame horse with it, then tap the horse to ride', horse_armor: 'Tap a tame horse to protect it',
    bed_item: 'Place it, then tap it at night to sleep till morning', arrow: 'Shoot these with a Bow',
    seeds: 'Seeds · tap farmland to plant wheat', pumpkin_seeds: 'Seeds · tap farmland to plant pumpkins',
    melon_seeds: 'Seeds · tap farmland to plant melons', cotton_seeds: 'Seeds · tap farmland to grow cotton',
    cotton: 'Make clothes from it at a Loom', loom: 'Block · tap it to make clothes', sink: 'Block · tap it to dye your clothes',
    workbench: 'Block · tap it to make bigger things', furnace: 'Block · tap it to cook food and melt ore',
    chest: 'Block · tap it to keep things in it', torch: 'Block · lights up the dark', ladder: 'Block · put it on a wall and climb it',
    bucket: 'Tap water with it to fill it', water_bucket: 'Tap to pour out the water', egg: 'Use it to bake a cake',
    glass_bottle: 'The Good Witch fills these with potions',
    fishing_rod: 'Tap water to cast. When the float dips and splashes, tap fast to reel in a fish!',
    raw_fish: 'Food · hold to eat, or cook it in a furnace. Cats love it', cooked_fish: 'Food · hold to eat. Yummy!',
    tropical_fish: 'A bright reef fish · cook it, eat it or swap it with a Fisher', kelp: 'Plant · grows under water',
    sea_grass: 'Plant · grows under water', golden_apple: 'Food · hold to eat. Very filling!',
  };
  return by[key] ?? ITEM_LINES[key] ?? null;
}

/** The popup's two lines: bold name (with the count) and what it is or does. */
export function itemInfo(s: Slot): { name: string; line: string } | null {
  if (!s) return null;
  const d = itemDef(s.id);
  const name = itemName(s.id) + (s.n > 1 ? ` ×${s.n}` : '');
  const parts: string[] = [];
  const sp = special(s.id);
  if (sp) parts.push(sp);
  else if (d.tool) parts.push(TOOL_KIND[d.tool.kind] ?? 'Tool');
  else if (d.armor) parts.push(`Armour · goes in the ${ARMOR_SLOT[d.armor.slot]} slot`);
  else if (d.cloth) parts.push(`Clothes · wear it in the 👗 Wardrobe (${WEAR_NAMES[d.cloth.slot]})`);
  else if (d.food) parts.push(`Food · hold to eat. Fills ${d.food.hunger / 2} 🍗`);
  else if (d.places !== undefined) parts.push(d.places === B.water ? 'Tap to pour out the water' : 'Tap to place it');
  else if (isBlockItem(s.id)) parts.push(block(s.id).solid ? 'Block · tap to place' : 'Tap to place it');
  else if (d.key.startsWith('dye_')) parts.push('Dye · for colouring wool and clothes');
  else if (!(fuelOf(s.id) > 0)) parts.push('Used for making things');
  // how much is left on tools, armour and paint
  const wear = d.tool?.uses ?? d.armor?.uses ?? d.uses ?? 0;
  if (wear) parts.push(`${Math.max(0, wear - (s.d ?? 0))} of ${wear} uses left`);
  if (fuelOf(s.id) > 0 && !d.tool) parts.push(parts.length ? 'Burns in a furnace' : 'Fuel · burns in a furnace');
  return { name, line: parts.join(' · ') };
}
