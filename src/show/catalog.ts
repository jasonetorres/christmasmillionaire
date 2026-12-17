export const shows = [
  { id: 'price', title: 'The Price Is Merry', icon: '🏷️', description: 'Guess the price without going over.' },
  { id: 'feud', title: 'Holiday Family Feud', icon: '☃️', description: 'Find the answers on the survey board.' },
  { id: 'wheel', title: 'Wheel of Winter', icon: '❄️', description: 'Spin, call a letter, and solve the holiday puzzle.' },
  { id: 'deal', title: 'Deal or No Sleigh', icon: '🎁', description: 'Pick a gift and decide when to take the banker’s offer.' },
  { id: 'sleigh', title: 'Sleigh What?', icon: '🛷', description: 'The crowd writes the jokes. The guest picks the winner.' },
] as const;

export const schedule = [
  { id: 'price', time: '2:00–3:00 PM ET', name: 'The Price Is Merry', icon: '🏷️', description: 'Guess the price without going over.' },
  { id: 'feud', time: '3:00–4:00 PM ET', name: 'Holiday Family Feud', icon: '☃️', description: 'Find the answers on the survey board.' },
  { id: 'wheel', time: '4:00–5:00 PM ET', name: 'Wheel of Winter', icon: '❄️', description: 'Spin, call a letter, and solve the holiday puzzle.' },
  { id: 'deal', time: '5:00–6:00 PM ET', name: 'Deal or No Sleigh', icon: '🎁', description: 'Pick a gift and decide when to take the banker’s offer.' },
  { id: 'sleigh', time: '6:00–7:00 PM ET', name: 'Sleigh What?', icon: '🛷', description: 'The crowd writes the jokes. The guest picks the winner.' },
  { id: 'millionaire', time: '7:00–8:00 PM ET', name: 'Christmas Millionaire', icon: '⭐', description: 'Climb the money ladder with three lifelines.' },
] as const;

export const prices = [
  ['Box of candy canes', 399], ['String of 100 holiday lights', 1299],
  ['Gingerbread house kit', 1499], ['Pair of fleece slippers', 2499],
  ['Tabletop artificial tree', 3499], ['Holiday cookie tin', 1199],
  ['Set of four festive mugs', 2199], ['Light-up lawn reindeer', 6999],
] as const;

export const puzzles = [
  ['Winter activity', 'SKATING UNDER THE STARS'],
  ['Holiday tradition', 'LEAVING COOKIES FOR SANTA'],
  ['Winter weather', 'SNOW DAY'],
  ['Around the house', 'STOCKINGS BY THE FIREPLACE'],
  ['Holiday food', 'GINGERBREAD HOUSE'],
  ['Holiday movie', 'THE MUPPET CHRISTMAS CAROL'],
  ['Winter gear', 'MITTENS AND A SCARF'],
  ['Holiday tradition', 'DRIVING TO SEE THE LIGHTS'],
] as const;

export const surveys = [
  ['Name something people forget when wrapping a gift.', [['Tape', 34], ['Scissors', 24], ['Gift tag', 19], ['Ribbon', 13], ['The gift receipt', 10]]],
  ['Name something you might find in a stocking.', [['Candy', 33], ['Socks', 24], ['Gift card', 21], ['Small toy', 14], ['Orange', 8]]],
  ['Name something that makes a snow day better.', [['Hot cocoa', 32], ['Sledding', 26], ['Sleeping in', 19], ['A movie', 15], ['Snowball fight', 8]]],
  ['Name a sound you hear during the holidays.', [['Bells', 35], ['Carols', 28], ['Wrapping paper', 17], ['Fire crackling', 12], ['Snowblower', 8]]],
  ['Name a holiday cookie people make.', [['Sugar cookie', 33], ['Gingerbread', 26], ['Chocolate chip', 19], ['Shortbread', 13], ['Thumbprint', 9]]],
  ['Name something that goes wrong with holiday lights.', [['Tangled wires', 36], ['A dead bulb', 28], ['Cord too short', 16], ['They fall down', 11], ['Wrong color', 9]]],
] as const;

export const sleighPrompts = [
  'The worst thing to hear Santa say coming down the chimney',
  'What the reindeer really talk about on the flight home',
  'A terrible name for a tenth reindeer',
  "What the elves' union is demanding this year",
  'The one gift that gets you uninvited next Christmas',
  'The worst thing to find in your stocking',
  "Santa's Wi-Fi password",
  'A rejected Christmas movie title',
  'What Frosty googles at 3 AM',
  "The real reason Rudolph's nose is red",
  'The worst thing to write in a Christmas card to your boss',
  'A holiday candle scent nobody asked for',
  'What Mrs. Claus does the second Santa leaves on Christmas Eve',
  "The worst way to find out Santa isn't coming",
  'A one-star review of the North Pole',
  "What the gingerbread man's last words were",
  'Something you should never say at the office holiday party',
  'The new thing that gets you on the naughty list',
  "What's actually inside the fruitcake",
  'The commit message Santa wrote at 11:59 PM on Christmas Eve',
  "A bug in Santa's delivery app",
  'What the snowman does for a living in July',
  'The worst toy an elf ever shipped',
  'The one thing Grandma should not have said at dinner',
  'A bad excuse for showing up without a gift',
  "What the Elf on the Shelf saw that it can't unsee",
  'A Christmas carol rewritten by a tired developer: the title',
  'The worst thing to use as tree decorations',
  "What Santa's GPS says when he misses a house",
  'The strangest thing anyone ever asked a mall Santa',
  'What the cookies and milk are secretly for',
  'A terrible slogan for a Christmas tree farm',
  'What your dog would ask Santa for',
  'The secret ingredient in the eggnog',
  'The worst thing to yell during a quiet snowfall',
  'How you can tell your neighbor has too many lights',
  'The most passive-aggressive Christmas gift',
  'What Santa puts on his resume',
  "The North Pole's least popular tourist attraction",
  'What the last present under the tree turned out to be',
] as const;
