// Things to collect for the missions board: state magnets, named lookouts along the highways, and pie flavors.

export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
  LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri',
  MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island',
  SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};
export const ALL_STATES = Object.keys(STATE_NAMES);
// no road goes to Alaska or Hawaii: port cities sell those magnets (ships and barges leave from there)
export const PORT_MAGNETS: Record<string, string[]> = { SEA: ['AK'], PDX: ['AK'], LAX: ['HI'], SFO: ['HI'], SAN: ['HI'] };
export const MAGNET_PRICE = 8;

// named scenic lookouts near the highways: [id, name, lat, lon, what you see]. Ones too far from any road are dropped at load.
export const LOOKOUTS: [string, string, number, number, string][] = [
  ['crown', 'Vista House at Crown Point', 45.539, -122.244, 'The Columbia River Gorge runs all the way to the horizon.'],
  ['multnomah', 'Multnomah Falls', 45.576, -122.116, 'A 620-foot waterfall, right next to the highway.'],
  ['snoqualmie', 'Snoqualmie Pass', 47.424, -121.413, 'Ski slopes and evergreen mountains on both sides.'],
  ['wanapum', 'Wanapum Vista', 46.935, -119.985, 'The Columbia River far below, between dry basalt cliffs.'],
  ['lookoutpass', 'Lookout Pass', 47.456, -115.698, 'The Idaho-Montana line, high in the Bitterroot Mountains.'],
  ['homestake', 'Homestake Pass', 45.921, -112.412, 'Giant granite boulders on the Continental Divide.'],
  ['bozeman', 'Bozeman Pass', 45.664, -110.801, 'Big sky ranch country in every direction.'],
  ['shasta', 'Mount Shasta Vista Point', 41.405, -122.385, 'A snowy volcano fills the whole windshield.'],
  ['lakeshasta', 'Lake Shasta Vista Point', 40.765, -122.325, 'Bright blue water winding between green hills.'],
  ['donner', 'Donner Summit', 39.318, -120.330, 'Granite peaks with Donner Lake far below.'],
  ['emigrant', 'Emigrant Gap Vista Point', 39.296, -120.672, 'Pine-covered canyons that wagon trains once crossed.'],
  ['cajon', 'Cajon Pass', 34.316, -117.470, 'Tilted rocks and trains snaking up the pass.'],
  ['desertview', 'Desert View Tower', 32.633, -116.107, 'A stone tower with a view across the desert into Mexico.'],
  ['hoover', 'Hoover Dam Bridge', 36.012, -114.742, 'A giant concrete dam holding back Lake Mead.'],
  ['virgin', 'Virgin River Gorge', 36.880, -113.835, 'The road squeezes between red canyon walls.'],
  ['sunsetpoint', 'Sunset Point', 34.193, -112.157, 'Saguaro-dotted desert spreading out below the mesa.'],
  ['texascanyon', 'Texas Canyon', 32.047, -110.070, 'Huge stacked boulders that look like a giant played with them.'],
  ['painted', 'Painted Desert', 35.065, -109.782, 'Hills striped red, pink and purple.'],
  ['divide_nm', 'Continental Divide', 35.425, -108.298, 'Rain on one side flows to the Atlantic, the other to the Pacific.'],
  ['labajada', 'La Bajada Hill', 35.552, -106.240, 'A long drop down a mesa, with mountains beyond.'],
  ['raton', 'Raton Pass', 36.990, -104.488, 'The old Santa Fe Trail crossing, right on the state line.'],
  ['guadalupe', 'Guadalupe Mountains View', 31.890, -104.840, 'El Capitan, a giant cliff rising out of the desert.'],
  ['spottedwolf', 'Spotted Wolf Canyon Viewpoint', 38.928, -110.673, 'A wall of rock the highway blasted right through.'],
  ['eaglecanyon', 'Eagle Canyon Vista', 38.879, -110.958, 'A deep canyon in the middle of the San Rafael Swell.'],
  ['glenwood', 'Glenwood Canyon', 39.570, -107.245, 'The Colorado River roaring through a narrow canyon.'],
  ['buffalo', 'Genesee Buffalo Overlook', 39.690, -105.290, 'A herd of real buffalo grazing below the highway.'],
  ['sherman', 'Sherman Summit', 41.240, -105.430, 'The highest point on I-80, with a giant Lincoln statue.'],
  ['perrine', 'Perrine Bridge', 42.598, -114.453, 'A bridge 486 feet above the Snake River Canyon.'],
  ['paintedcanyon', 'Painted Canyon Overlook', 46.890, -103.380, 'Badlands in stripes, with wild bison wandering through.'],
  ['badlands', 'Badlands Pinnacles Overlook', 43.890, -102.230, 'Jagged spires and gullies as far as you can see.'],
  ['chamberlain', 'Missouri River Overlook', 43.780, -99.330, 'Where Lewis and Clark paddled up the wide Missouri.'],
  ['thompson', 'Thompson Hill', 46.725, -92.185, 'Lake Superior and the city of Duluth spread out below.'],
  ['arbuckle', 'Arbuckle Mountains', 34.430, -97.170, 'Rock layers folded up on their sides by ancient mountains.'],
  ['mackinac', 'Mackinac Bridge View', 45.780, -84.730, 'A five-mile bridge between two Great Lakes.'],
  ['monteagle', 'Monteagle Mountain', 35.230, -85.850, 'Tennessee valleys from the top of a steep climb.'],
  ['pigeon', 'Pigeon River Gorge', 35.750, -83.050, 'Smoky mountain ridges fading into blue haze.'],
  ['fancygap', 'Fancy Gap Overlook', 36.665, -80.700, 'The Blue Ridge drops away to rolling farmland.'],
  ['afton', 'Afton Mountain Overlook', 38.030, -78.860, 'The Shenandoah Valley stretched out like a quilt.'],
  ['i80high', 'Highest Point on I-80 East', 41.100, -78.370, 'The top of I-80 east of the Mississippi.'],
  ['watergap', 'Delaware Water Gap', 40.970, -75.130, 'A river slicing straight through a mountain ridge.'],
  ['becket', 'Highest Point on the Mass Pike', 42.300, -73.050, 'Berkshire hills, the top of I-90 east of South Dakota.'],
];
export const LOOKOUT_GOAL = 25;

// pies: [id, name, states where it shows up (empty = anywhere)]
export const PIES: [string, string, string[]][] = [
  ['apple', 'Apple', []], ['cherry', 'Cherry', []], ['blueberry', 'Blueberry', []], ['pecan', 'Pecan', []], ['pumpkin', 'Pumpkin', []],
  ['lemon', 'Lemon meringue', []], ['choc', 'Chocolate cream', []], ['coconut', 'Coconut cream', []], ['banana', 'Banana cream', []],
  ['peach', 'Peach', []], ['rhubarb', 'Strawberry rhubarb', []], ['potpie', 'Chicken pot pie', []], ['blackberry', 'Blackberry', []],
  ['silk', 'French silk', []],
  ['keylime', 'Key lime', ['FL']], ['huckle', 'Huckleberry', ['MT', 'ID', 'WA']], ['marion', 'Marionberry', ['OR']],
  ['shoofly', 'Shoofly', ['PA']], ['sugarcream', 'Sugar cream', ['IN']], ['greenchile', 'Green chile apple', ['NM', 'AZ']],
  ['sourcream', 'Sour cream raisin', ['IA', 'NE', 'MN', 'SD']], ['chess', 'Chess', ['TN', 'KY', 'VA', 'NC', 'GA', 'SC']],
  ['sweetpotato', 'Sweet potato', ['GA', 'SC', 'AL', 'MS', 'LA', 'NC']], ['mudpie', 'Mississippi mud', ['MS', 'LA', 'AL', 'AR']],
  ['peanut', 'Peanut butter', ['GA', 'AL', 'TN']], ['frito', 'Frito pie (it is not dessert)', ['TX', 'NM', 'OK']],
  ['maple', 'Maple cream', ['VT', 'NH', 'NY']], ['wildblue', 'Wild blueberry', ['ME', 'NH']], ['cranberry', 'Cranberry', ['MA', 'WI', 'NJ']],
  ['bostoncream', 'Boston cream', ['MA', 'CT', 'RI']], ['tartcherry', 'Tart cherry', ['MI', 'WI']], ['bourbon', 'Bourbon chocolate walnut', ['KY']],
  ['olallie', 'Olallieberry', ['CA']], ['apricot', 'Apricot', ['CA', 'UT']], ['persimmon', 'Persimmon', ['IN', 'IL']],
];
export const PIE_GOAL = 15;
