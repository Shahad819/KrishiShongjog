// Static Bangladesh crop calendar reference. Independent of live weather providers, AI, and farmer planting dates.
// Durations are planning ranges; variety, district, planting method, and season can change actual maturity.
const bangladeshCropCalendar = [
  {
    cropId: 'miniket-rice', cropName: 'Miniket rice', cropNameBn: 'মিনিকেট ধান',
    durationMinDays: 130, durationMaxDays: 150, planningDurationDays: 140,
    durationNote: 'Approximate only: Miniket is commonly a market/variety name. Confirm the actual seed variety for a precise duration.',
    seasons: [
      { name: 'Boro', nurseryMonths: [11, 12, 1], plantingMonths: [12, 1, 2], transplantMonths: [12, 1, 2], harvestMonths: [4, 5] },
      { name: 'Aus', nurseryMonths: [2, 3], plantingMonths: [3, 4], transplantMonths: [3, 4], harvestMonths: [7, 8] },
      { name: 'Aman', nurseryMonths: [6, 7], plantingMonths: [7, 8], transplantMonths: [7, 8], harvestMonths: [11, 12, 1] },
    ],
    sourceNotes: ['Bangladesh rice crop calendars (BAMIS/BBS); variety-specific Miniket duration requires seed-variety confirmation.'],
  },
  {
    cropId: 'diamond-potato', cropName: 'Diamond potato', cropNameBn: 'ডায়মন্ড আলু',
    durationMinDays: 80, durationMaxDays: 120, planningDurationDays: 100,
    durationNote: 'General early-to-medium potato planning range; confirm the exact Diamond seed lot/variety maturity with the supplier.',
    seasons: [{ name: 'Rabi / winter', nurseryMonths: [], plantingMonths: [11, 12], transplantMonths: [], harvestMonths: [2, 3] }],
    sourceNotes: ['BAMIS potato production guidance and Bangladesh variety trials; the range is not a verified Diamond-specific trial result.'],
  },
  {
    cropId: 'deshi-onion', cropName: 'Deshi onion', cropNameBn: 'দেশি পেঁয়াজ',
    durationMinDays: 95, durationMaxDays: 140, planningDurationDays: 130,
    durationNote: 'Variety and method matter substantially; Bangladesh onion varieties include shorter and longer duration types.',
    seasons: [
      { name: 'Rabi / winter', nurseryMonths: [9, 10], plantingMonths: [10, 11, 12], transplantMonths: [11, 12], harvestMonths: [2, 3] },
      { name: 'Summer (where suitable)', nurseryMonths: [1, 2], plantingMonths: [2, 3], transplantMonths: [2, 3], harvestMonths: [6, 7, 8] },
    ],
    sourceNotes: ['BARI onion variety guidance and Bangladesh seasonal production references; select the actual variety for a precise duration.'],
  },
  {
    cropId: 'red-tomato', cropName: 'Red tomato', cropNameBn: 'লাল টমেটো',
    durationMinDays: 90, durationMaxDays: 180, planningDurationDays: 130,
    durationNote: 'Broad Bangladesh planning range across varieties and seasons; first picking and final harvest dates differ.',
    seasons: [
      { name: 'Rabi / winter', nurseryMonths: [8, 9, 10], plantingMonths: [9, 10, 11], transplantMonths: [10, 11], harvestMonths: [12, 1, 2, 3] },
      { name: 'Summer (heat-tolerant varieties)', nurseryMonths: [4, 5], plantingMonths: [5, 6], transplantMonths: [5, 6], harvestMonths: [7, 8, 9] },
    ],
    sourceNotes: ['BARI tomato variety information and Bangladesh tomato production guidance; variety and season determine the actual picking period.'],
  },
];

module.exports = { bangladeshCropCalendar };
