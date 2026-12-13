/**
 * The viewer's species metadata tables, moved verbatim from the original index.html
 * dock. These tables carry the display name, latin name, accent color and category
 * for all 84 species — including the five buildings (coop, stable, woodshed,
 * watermill, orchard_land) whose entries in public/models/places_buildings_b.js
 * have no `name`, so the SpeciesService can always answer displayName().
 */

export type ViewerCategory =
  'trees' | 'veggies' | 'animals' | 'characters' | 'places' | 'elements' | 'decor';

export interface SpeciesMeta {
  id: string;
  name: string;
  latin: string;
  color: string;
  sub?: string;
  cat: ViewerCategory;
}

export const treeOrder: SpeciesMeta[] = [
  {
    id: 'apple',
    name: 'Apple',
    latin: 'Malus domestica',
    color: '#d63329',
    sub: '3D Fruit Tree · Drag to orbit 360°',
    cat: 'trees',
  },
  { id: 'orange', name: 'Orange', latin: 'Citrus × sinensis', color: '#ec7a16', cat: 'trees' },
  { id: 'banana', name: 'Banana', latin: 'Musa acuminata', color: '#f2cf3d', cat: 'trees' },
  { id: 'lemon', name: 'Lemon', latin: 'Citrus limon', color: '#f4d12d', cat: 'trees' },
  { id: 'cherry', name: 'Cherry', latin: 'Prunus avium', color: '#a61020', cat: 'trees' },
  { id: 'peach', name: 'Peach', latin: 'Prunus persica', color: '#f28e4b', cat: 'trees' },
  { id: 'mango', name: 'Mango', latin: 'Mangifera indica', color: '#e67b2e', cat: 'trees' },
  { id: 'coconut', name: 'Coconut Palm', latin: 'Cocos nucifera', color: '#6e8e38', cat: 'trees' },
  {
    id: 'pomegranate',
    name: 'Pomegranate',
    latin: 'Punica granatum',
    color: '#c92b32',
    cat: 'trees',
  },
  { id: 'fig', name: 'Fig', latin: 'Ficus carica', color: '#683b6e', cat: 'trees' },
  { id: 'pear', name: 'Pear', latin: 'Pyrus communis', color: '#a5be3f', cat: 'trees' },
  {
    id: 'strawberry',
    name: 'Strawberry',
    latin: 'Fragaria × ananassa',
    color: '#d41b22',
    cat: 'trees',
  },
];

export const veggieOrder: SpeciesMeta[] = [
  { id: 'tomato', name: 'Tomato', latin: 'Solanum lycopersicum', color: '#de2418', cat: 'veggies' },
  { id: 'carrot', name: 'Carrot', latin: 'Daucus carota', color: '#f07218', cat: 'veggies' },
  { id: 'corn', name: 'Corn', latin: 'Zea mays', color: '#f2c12c', cat: 'veggies' },
  { id: 'pumpkin', name: 'Pumpkin', latin: 'Cucurbita pepo', color: '#e66512', cat: 'veggies' },
  {
    id: 'eggplant',
    name: 'Eggplant',
    latin: 'Solanum melongena',
    color: '#6b2680',
    cat: 'veggies',
  },
  { id: 'pepper', name: 'Bell Pepper', latin: 'Capsicum annuum', color: '#e63b22', cat: 'veggies' },
  { id: 'cabbage', name: 'Cabbage', latin: 'Brassica oleracea', color: '#78b86e', cat: 'veggies' },
  {
    id: 'broccoli',
    name: 'Broccoli',
    latin: 'Brassica oleracea var. italica',
    color: '#2e7029',
    cat: 'veggies',
  },
  { id: 'onion', name: 'Red Onion', latin: 'Allium cepa', color: '#8f2c55', cat: 'veggies' },
  { id: 'cucumber', name: 'Cucumber', latin: 'Cucumis sativus', color: '#3b8a29', cat: 'veggies' },
  { id: 'radish', name: 'Radish', latin: 'Raphanus sativus', color: '#d91c3a', cat: 'veggies' },
  { id: 'pea', name: 'Green Pea', latin: 'Pisum sativum', color: '#56a331', cat: 'veggies' },
];

export const animalOrder: SpeciesMeta[] = [
  { id: 'cow', name: 'Cow', latin: 'Bos taurus', color: '#262626', cat: 'animals' },
  {
    id: 'buffalo',
    name: 'Water Buffalo',
    latin: 'Bubalus bubalis',
    color: '#34373e',
    cat: 'animals',
  },
  { id: 'horse', name: 'Horse', latin: 'Equus caballus', color: '#8b4726', cat: 'animals' },
  {
    id: 'donkey',
    name: 'Donkey',
    latin: 'Equus africanus asinus',
    color: '#7c756d',
    cat: 'animals',
  },
  { id: 'sheep', name: 'Sheep', latin: 'Ovis aries', color: '#ede7d8', cat: 'animals' },
  { id: 'goat', name: 'Goat', latin: 'Capra hircus', color: '#bfa882', cat: 'animals' },
  { id: 'alpaca', name: 'Alpaca', latin: 'Vicugna pacos', color: '#e8dcc4', cat: 'animals' },
  {
    id: 'chicken',
    name: 'Chicken',
    latin: 'Gallus gallus domesticus',
    color: '#b85d2e',
    cat: 'animals',
  },
  {
    id: 'rooster',
    name: 'Rooster',
    latin: 'Gallus gallus domesticus',
    color: '#9e2a1c',
    cat: 'animals',
  },
  { id: 'duck', name: 'Duck', latin: 'Anas platyrhynchos', color: '#2c6e49', cat: 'animals' },
  { id: 'goose', name: 'Goose', latin: 'Anser anser domesticus', color: '#f2efe9', cat: 'animals' },
  { id: 'turkey', name: 'Turkey', latin: 'Meleagris gallopavo', color: '#5e3824', cat: 'animals' },
  {
    id: 'rabbit',
    name: 'Rabbit',
    latin: 'Oryctolagus cuniculus',
    color: '#c89d72',
    cat: 'animals',
  },
  {
    id: 'dog',
    name: 'Farm Dog',
    latin: 'Canis lupus familiaris',
    color: '#242424',
    cat: 'animals',
  },
  { id: 'cat', name: 'Barn Cat', latin: 'Felis catus', color: '#d4813b', cat: 'animals' },
  { id: 'pig', name: 'Pig', latin: 'Sus scrofa domesticus', color: '#e6a5a1', cat: 'animals' },
  {
    id: 'piglet',
    name: 'Piglet',
    latin: 'Sus scrofa domesticus',
    color: '#f2bab6',
    cat: 'animals',
  },
  { id: 'boar', name: 'Boar', latin: 'Sus scrofa', color: '#544034', cat: 'animals' },
  { id: 'mule', name: 'Mule', latin: 'Equus mulus', color: '#6d4c3d', cat: 'animals' },
  { id: 'llama', name: 'Llama', latin: 'Lama glama', color: '#dfd3c3', cat: 'animals' },
  { id: 'quail', name: 'Quail', latin: 'Coturnix coturnix', color: '#8c6d53', cat: 'animals' },
  { id: 'pigeon', name: 'Pigeon', latin: 'Columba livia', color: '#76828e', cat: 'animals' },
  { id: 'peacock', name: 'Peacock', latin: 'Pavo cristatus', color: '#0b7285', cat: 'animals' },
  {
    id: 'chick',
    name: 'Chick',
    latin: 'Gallus gallus domesticus',
    color: '#f8d44c',
    cat: 'animals',
  },
  {
    id: 'duckling',
    name: 'Duckling',
    latin: 'Anas platyrhynchos',
    color: '#f5c842',
    cat: 'animals',
  },
  { id: 'lamb', name: 'Lamb', latin: 'Ovis aries', color: '#f4efe4', cat: 'animals' },
  { id: 'calf', name: 'Calf', latin: 'Bos taurus', color: '#9c6644', cat: 'animals' },
  { id: 'goat_kid', name: 'Goat Kid', latin: 'Capra hircus', color: '#d5c3a8', cat: 'animals' },
  { id: 'foal', name: 'Foal', latin: 'Equus caballus', color: '#a45d36', cat: 'animals' },
  {
    id: 'turkey_chick',
    name: 'Turkey Chick',
    latin: 'Meleagris gallopavo',
    color: '#b99268',
    cat: 'animals',
  },
];

export const placeOrder: SpeciesMeta[] = [
  { id: 'barn', name: 'Red Barn', latin: 'Gambrel Timber Barn', color: '#a82820', cat: 'places' },
  {
    id: 'silo',
    name: 'Grain Silo',
    latin: 'Galvanized Tower & Auger',
    color: '#9da8b3',
    cat: 'places',
  },
  {
    id: 'farmhouse',
    name: 'Farmhouse',
    latin: 'Wrap-Around Porch Homestead',
    color: '#dfd3be',
    cat: 'places',
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    latin: 'Glass & Cedar Conservatory',
    color: '#6aa89e',
    cat: 'places',
  },
  {
    id: 'windmill',
    name: 'Windmill',
    latin: 'Lattice Water-Pump Tower',
    color: '#8b98a6',
    cat: 'places',
  },
  {
    id: 'coop',
    name: 'Chicken Coop',
    latin: 'Elevated Coop & Wire Run',
    color: '#9e683b',
    cat: 'places',
  },
  {
    id: 'stable',
    name: 'Horse Stable',
    latin: 'Dutch-Door Paddock Barn',
    color: '#784c2e',
    cat: 'places',
  },
  {
    id: 'woodshed',
    name: 'Tool Shed',
    latin: 'Open-Bay Hay & Tool Shelter',
    color: '#8c6b4a',
    cat: 'places',
  },
  {
    id: 'watermill',
    name: 'Watermill',
    latin: 'Stone Gristmill & Wheel',
    color: '#7a7972',
    cat: 'places',
  },
  {
    id: 'wheatfield',
    name: 'Wheat Field',
    latin: 'Golden Cereal Crop Plot',
    color: '#d8a836',
    cat: 'places',
  },
  {
    id: 'pasture',
    name: 'Pasture',
    latin: 'Fenced Meadow Paddock',
    color: '#5c8c38',
    cat: 'places',
  },
  {
    id: 'orchard_land',
    name: 'Orchard Plot',
    latin: 'Trellised Fruit Tree Rows',
    color: '#688e3e',
    cat: 'places',
  },
  {
    id: 'rice_paddy',
    name: 'Rice Terrace',
    latin: 'Flooded Stepped Paddy Field',
    color: '#4c8a72',
    cat: 'places',
  },
  {
    id: 'vineyard',
    name: 'Vineyard',
    latin: 'Trellised Grapevine Slope',
    color: '#683c7a',
    cat: 'places',
  },
  {
    id: 'pond',
    name: 'Farm Pond',
    latin: 'Spring-Fed Irrigation Pond',
    color: '#2e6e7c',
    cat: 'places',
  },
];

export const elementOrder: SpeciesMeta[] = [
  {
    id: 'tractor',
    name: 'Tractor',
    latin: 'Row-Crop Diesel Tractor',
    color: '#b8241c',
    cat: 'elements',
  },
  { id: 'plow', name: 'Plow', latin: '3-Bottom Moldboard Plow', color: '#296a38', cat: 'elements' },
  {
    id: 'wagon',
    name: 'Harvest Wagon',
    latin: 'Spoked-Wheel Timber Wagon',
    color: '#875b36',
    cat: 'elements',
  },
  {
    id: 'wheelbarrow',
    name: 'Wheelbarrow',
    latin: 'Single-Wheel Steel Cart',
    color: '#35783a',
    cat: 'elements',
  },
  {
    id: 'hay_bale',
    name: 'Hay Bales',
    latin: 'Rolled & Stacked Bales + Fork',
    color: '#d9af43',
    cat: 'elements',
  },
  {
    id: 'scarecrow',
    name: 'Scarecrow',
    latin: 'Flannel & Straw Field Guard',
    color: '#b52f24',
    cat: 'elements',
  },
  {
    id: 'water_well',
    name: 'Water Well',
    latin: 'Fieldstone Windlass Well',
    color: '#88847b',
    cat: 'elements',
  },
  {
    id: 'water_pump',
    name: 'Water Pump',
    latin: 'Cast-Iron Pitcher Pump',
    color: '#a42420',
    cat: 'elements',
  },
  {
    id: 'beehive',
    name: 'Beehive',
    latin: 'Langstroth Wooden Apiary',
    color: '#eab422',
    cat: 'elements',
  },
  {
    id: 'milk_cans',
    name: 'Milk Cans',
    latin: 'Steel Churns & Milking Stool',
    color: '#cfd7de',
    cat: 'elements',
  },
  {
    id: 'woodpile',
    name: 'Woodpile & Axe',
    latin: 'Chopping Stump & Split Logs',
    color: '#8b5c34',
    cat: 'elements',
  },
  {
    id: 'barrel_press',
    name: 'Barrels & Press',
    latin: 'Oak Casks & Basket Cider Press',
    color: '#7e5330',
    cat: 'elements',
  },
  {
    id: 'tools_rack',
    name: 'Tool Rack',
    latin: 'Spade, Rake, Hoe, Scythe & Can',
    color: '#8f623c',
    cat: 'elements',
  },
  {
    id: 'feed_manger',
    name: 'Hay Manger',
    latin: 'Slatted Rack & Oats Grain Sacks',
    color: '#dfb448',
    cat: 'elements',
  },
  {
    id: 'mailbox',
    name: 'Farm Mailbox',
    latin: 'Roadside Post, Box & Sunflowers',
    color: '#c9241e',
    cat: 'elements',
  },
];

export const decorOrder: SpeciesMeta[] = [
  {
    id: 'sunflower_patch',
    name: 'Sunflowers',
    latin: 'Helianthus Ornamental Clump',
    color: '#f4be1e',
    cat: 'decor',
  },
  {
    id: 'wildflower_bed',
    name: 'Flower Bed',
    latin: 'Poppies, Daisies & Lavender',
    color: '#d92822',
    cat: 'decor',
  },
  {
    id: 'flower_wagon',
    name: 'Flower Cart',
    latin: 'Painted Planter Display Cart',
    color: '#e84878',
    cat: 'decor',
  },
  {
    id: 'birdbath',
    name: 'Birdbath',
    latin: 'Limestone Pedestal & Songbirds',
    color: '#c9c4b8',
    cat: 'decor',
  },
  {
    id: 'garden_arch',
    name: 'Rose Arch',
    latin: 'Cedar Trellis & Climbing Roses',
    color: '#d4223a',
    cat: 'decor',
  },
  {
    id: 'white_gazebo',
    name: 'Gazebo',
    latin: 'Octagonal Country Pavilion',
    color: '#f3efe6',
    cat: 'decor',
  },
  {
    id: 'picket_arbor',
    name: 'Bench & Lamp',
    latin: 'Teak Bench & Coach Lamppost',
    color: '#ffbe52',
    cat: 'decor',
  },
  {
    id: 'fountain',
    name: 'Stone Fountain',
    latin: 'Two-Tier Scalloped Courtyard Pool',
    color: '#3b92a6',
    cat: 'decor',
  },
  {
    id: 'butterfly_garden',
    name: 'Butterfly Patch',
    latin: 'Coneflowers & Pollinators',
    color: '#c254b8',
    cat: 'decor',
  },
  {
    id: 'fairy_lanterns',
    name: 'String Lanterns',
    latin: 'Cedar Posts & Festoon Bulbs',
    color: '#ffaa38',
    cat: 'decor',
  },
  {
    id: 'rock_garden',
    name: 'Rock Garden',
    latin: 'Mossy Boulders, Ferns & Sage',
    color: '#527d32',
    cat: 'decor',
  },
  {
    id: 'wishing_bridge',
    name: 'Garden Bridge',
    latin: 'Arched Cedar Brook Footbridge',
    color: '#8f6038',
    cat: 'decor',
  },
  {
    id: 'birdhouse_post',
    name: 'Dovecote',
    latin: 'Painted Country Birdhouse',
    color: '#4b7e5c',
    cat: 'decor',
  },
  {
    id: 'hedge_topiary',
    name: 'Topiary Urns',
    latin: 'Boxwood Hedge & Stone Urns',
    color: '#4b8a32',
    cat: 'decor',
  },
  {
    id: 'wind_spinner',
    name: 'Wind Spinner',
    latin: 'Kinetic Copper & Patina Chimes',
    color: '#c86d3b',
    cat: 'decor',
  },
];

export const characterOrder: SpeciesMeta[] = [
  {
    id: 'farmer',
    name: 'Farmer',
    latin: 'Head Homestead Grower',
    color: '#c23b2b',
    sub: 'Farm Character · Plaid Flannel & Denim Overalls',
    cat: 'characters',
  },
  {
    id: 'farmer_woman',
    name: 'Farm Woman',
    latin: 'Orchard & Harvest Keeper',
    color: '#d65a31',
    sub: 'Farm Character · Sun Hat & Apple Basket',
    cat: 'characters',
  },
  {
    id: 'rancher',
    name: 'Rancher',
    latin: 'Cattle & Horse Herdsman',
    color: '#8c5228',
    sub: 'Farm Character · Stetson, Chaps & Lasso',
    cat: 'characters',
  },
  {
    id: 'shepherd',
    name: 'Shepherd',
    latin: 'Highland Flock Keeper',
    color: '#9c8f78',
    sub: 'Farm Character · Wool Cloak & Wooden Crook',
    cat: 'characters',
  },
  {
    id: 'gardener',
    name: 'Gardener',
    latin: 'Greenhouse & Flower Botanist',
    color: '#4e8a4c',
    sub: 'Farm Character · Apron & Watering Can',
    cat: 'characters',
  },
  {
    id: 'baker',
    name: 'Baker',
    latin: 'Artisan Hearth & Bread Maker',
    color: '#e8c07d',
    sub: 'Farm Character · Chef Toque & Bread Peel',
    cat: 'characters',
  },
  {
    id: 'dairymaid',
    name: 'Milkmaid',
    latin: 'Dairy & Creamery Tender',
    color: '#5278a4',
    sub: 'Farm Character · Bodice Vest & Milk Pail',
    cat: 'characters',
  },
  {
    id: 'blacksmith',
    name: 'Blacksmith',
    latin: 'Farrier & Ironwork Artisan',
    color: '#4d4642',
    sub: 'Farm Character · Leather Apron & Forged Hammer',
    cat: 'characters',
  },
  {
    id: 'veterinarian',
    name: 'Farm Veterinarian',
    latin: 'Livestock Care Specialist',
    color: '#2c8c84',
    sub: 'Farm Character · Field Coat & Medical Kit',
    cat: 'characters',
  },
  {
    id: 'fisher',
    name: 'Fisherman',
    latin: 'Pond & Dock Angler',
    color: '#d99b1e',
    sub: 'Farm Character · Yellow Slicker & Fishing Rod',
    cat: 'characters',
  },
];

export const speciesOrder: SpeciesMeta[] = [
  ...treeOrder,
  ...veggieOrder,
  ...animalOrder,
  ...characterOrder,
  ...placeOrder,
  ...elementOrder,
  ...decorOrder,
];

/** Viewer dock category -> contract category (CONTRACTS.md sections 5 and 6). */
export const CONTRACT_CATEGORY: Record<
  ViewerCategory,
  'fruit' | 'veggie' | 'animal' | 'character' | 'place' | 'element' | 'decor'
> = {
  trees: 'fruit',
  veggies: 'veggie',
  animals: 'animal',
  characters: 'character',
  places: 'place',
  elements: 'element',
  decor: 'decor',
};

/** Registry order per dock category, exactly the order the page has always used. */
export function orderForCat(cat: ViewerCategory): SpeciesMeta[] {
  switch (cat) {
    case 'trees':
      return treeOrder;
    case 'veggies':
      return veggieOrder;
    case 'animals':
      return animalOrder;
    case 'characters':
      return characterOrder;
    case 'places':
      return placeOrder;
    case 'elements':
      return elementOrder;
    case 'decor':
      return decorOrder;
  }
}
