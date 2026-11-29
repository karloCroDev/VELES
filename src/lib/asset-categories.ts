/**
 * Asset categories in Credential bit order, exactly as listed in Figma "Category Tile" (28:285):
 * row 1 vozila (M1, N1–N3, L, M2/M3, O, traktori i radni strojevi, G), row 2 plovila
 * (brodice … plovila u gradnji). Bit 0 = osobni automobil … bit 13 = plovilo u gradnji, so
 * "osobni automobili + teretna vozila" = bitmaska 3. This is the single source of truth —
 * never reorder entries, as the bit index is committed in Credentials.
 */
export const ASSET_CATEGORIES = [
  { bit: 0, group: "Vozila", code: "M1", label: "Osobni automobil", pluralLabel: "Osobni automobili", description: "M1 · snaga motora (kW)", icon: "directions_car" },
  { bit: 1, group: "Vozila", code: "N1–N3", label: "Teretno vozilo", pluralLabel: "Teretna vozila", description: "N1–N3 · nosivost (t)", icon: "local_shipping" },
  { bit: 2, group: "Vozila", code: "L", label: "Motocikl", pluralLabel: "Motocikli, mopedi i četverocikli", description: "L · obujam (cm³), električni u kW", icon: "two_wheeler" },
  { bit: 3, group: "Vozila", code: "M2/M3", label: "Autobus", pluralLabel: "Autobusi", description: "M2, M3 · broj sjedala i namjena", icon: "directions_bus" },
  { bit: 4, group: "Vozila", code: "O", label: "Priključno vozilo", pluralLabel: "Priključna vozila", description: "O · nosivost (t)", icon: "rv_hookup" },
  { bit: 5, group: "Vozila", code: undefined, label: "Traktor ili radni stroj", pluralLabel: "Traktori i radni strojevi", description: "Snaga (kW) ili vrsta stroja", icon: "agriculture" },
  { bit: 6, group: "Vozila", code: "G", label: "Specijalno vozilo", pluralLabel: "Specijalna vozila", description: "G · namjena uz nosivost ili snagu", icon: "fire_truck" },
  { bit: 7, group: "Plovila", code: undefined, label: "Brodica", pluralLabel: "Brodice", description: "Do 15 m · motor iznad 15 kW", icon: "directions_boat" },
  { bit: 8, group: "Plovila", code: undefined, label: "Jahta", pluralLabel: "Jahte", description: "Iznad 15 m · obvezno i kasko", icon: "sailing" },
  { bit: 9, group: "Plovila", code: undefined, label: "Jedrilica", pluralLabel: "Jedrilice", description: "Jarbol, jedra, pomoćni motor", icon: "sailing" },
  { bit: 10, group: "Plovila", code: undefined, label: "Brzo plovilo", pluralLabel: "Brza plovila", description: "Gliseri i jet-ski", icon: "speed" },
  { bit: 11, group: "Plovila", code: undefined, label: "Gospodarsko plovilo", pluralLabel: "Gospodarska plovila", description: "Charter i prijevoz putnika", icon: "directions_boat_filled" },
  { bit: 12, group: "Plovila", code: undefined, label: "Ribarski ili radni brod", pluralLabel: "Ribarski i radni brodovi", description: "Iznad 15 m ili 15 GT", icon: "anchor" },
  { bit: 13, group: "Plovila", code: undefined, label: "Plovilo u gradnji", pluralLabel: "Plovila u gradnji ili na suhom vezu", description: "Požar, krađa, nepogode", icon: "construction" },
] as const;

export type AssetCategory = (typeof ASSET_CATEGORIES)[number];
