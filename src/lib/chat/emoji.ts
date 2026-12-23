// A hand-picked set with words to find each by. Everything is drawn by the device's own font, nothing is downloaded.
const SETS: [string, string, string][] = [
  ["Faces", "😀", "😀 grin happy|😃 smile happy|😄 laugh happy|😁 beam teeth|😆 laughing squint|😅 sweat relief|🤣 rolling laughing|😂 joy tears laughing|🙂 slight smile|🙃 upside down|😉 wink|😊 blush warm|😇 angel halo|🥰 love hearts|😍 heart eyes love|🤩 star struck wow|😘 kiss|😋 yum tasty|😛 tongue|😜 wink tongue silly|🤪 zany crazy|🤗 hug|🤭 giggle oops|🫢 gasp|🤫 quiet secret|🤔 thinking hmm|🫡 salute|🤨 eyebrow doubt|😐 neutral|😑 blank|🫥 invisible|😶 speechless|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace awkward|😌 relieved calm|😔 sad pensive|😪 sleepy|🤤 drool|😴 sleep zzz|😷 mask sick|🤒 fever sick|🤢 nausea|🤮 vomit|🥵 hot|🥶 cold freezing|🥴 woozy|😵‍💫 dizzy|🤯 mind blown|🤠 cowboy|🥳 party celebrate|🥸 disguise|😎 cool sunglasses|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 frown|😮 surprised|😲 astonished|😳 flushed|🥺 pleading please|🥹 holding tears touched|😨 fear|😰 anxious|😢 cry|😭 sob crying|😱 scream|😖 confounded|😣 struggle|😞 disappointed|😓 downcast|😩 weary|😫 tired|🥱 yawn bored|😤 huff proud|😡 angry|🤬 swearing|😈 devil mischief|💀 skull dead|💩 poop|🤡 clown|👻 ghost boo|👽 alien|🤖 robot"],
  ["Hands and people", "👋", "👋 wave hello bye|🤚 raised hand|✋ stop hand|🖖 vulcan|👌 ok perfect|🤌 pinched italian|🤏 tiny pinch|✌️ peace|🤞 luck fingers crossed|🫰 snap|🤟 love you|🤘 rock|🤙 call me|👈 left|👉 right|👆 up|👇 down|☝️ one point|👍 thumbs up yes good|👎 thumbs down no|✊ fist|👊 punch|🤛 bump|🤜 bump|👏 clap bravo|🙌 hooray praise|🫶 heart hands|👐 open hands|🤝 handshake deal|🙏 thanks please pray|✍️ write|💅 nails|🤳 selfie|💪 strong muscle|👀 eyes look|🧠 brain|🫀 heart organ|👶 baby|🧑‍💻 coder laptop|🧙 wizard|🧚 fairy|🧛 vampire|🧟 zombie|🙋 raise question|🙅 no|🙆 ok|💁 info|🤷 shrug|🤦 facepalm|🏃 run|💃 dance|🕺 dance|🧘 calm yoga|🛌 sleep bed"],
  ["Hearts and signs", "❤️", "❤️ red heart love|🧡 orange heart|💛 yellow heart|💚 green heart|🩵 light blue heart|💙 blue heart|💜 purple heart|🩷 pink heart|🖤 black heart|🤍 white heart|🤎 brown heart|💔 broken heart|❤️‍🔥 heart fire|💖 sparkling heart|💗 growing heart|💓 beating heart|💞 hearts|💕 hearts|💘 arrow heart|💯 hundred|✅ done check yes|❌ no cross|❓ question|❗ important|⚠️ warning|🚫 forbidden|♻️ recycle|💤 sleep|💢 anger|💥 boom|💫 dizzy star|💦 splash|💨 fast|🔔 bell|🔇 mute|➕ plus|✨ sparkles|⭐ star|🌟 glowing star|🔥 fire hot lit|🎵 music note|🎶 music"],
  ["Nature", "🌸", "🐶 dog|🐱 cat|🐭 mouse|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🙈 see no evil|🙉 hear no evil|🙊 speak no evil|🐔 chicken|🐧 penguin|🐦 bird|🦆 duck|🦉 owl|🦇 bat|🐺 wolf|🐴 horse|🦄 unicorn|🐝 bee|🦋 butterfly|🐌 snail|🐞 ladybug|🐢 turtle|🐍 snake|🦖 dinosaur|🐙 octopus|🦑 squid|🦀 crab|🐠 fish|🐬 dolphin|🐳 whale|🦈 shark|🐘 elephant|🦥 sloth|🦔 hedgehog|🌸 blossom flower|🌹 rose|🌻 sunflower|🌷 tulip|🌱 sprout|🌲 tree|🌵 cactus|🍀 luck clover|🍁 autumn leaf|🍄 mushroom|🌍 earth world|🌙 moon night|🌝 moon face|☀️ sun|⛅ cloud|🌧️ rain|⛈️ storm|❄️ snow|☃️ snowman|🌈 rainbow|🌊 wave sea|☄️ comet|🪐 planet|🌌 galaxy night"],
  ["Food", "🍕", "🍎 apple|🍌 banana|🍓 strawberry|🍒 cherry|🍑 peach|🍍 pineapple|🥝 kiwi|🍉 watermelon|🍇 grapes|🍋 lemon|🥑 avocado|🥕 carrot|🌽 corn|🌶️ chili hot|🥐 croissant|🍞 bread|🧀 cheese|🥚 egg|🥞 pancakes|🥓 bacon|🍔 burger|🍟 fries|🍕 pizza|🌭 hot dog|🥪 sandwich|🌮 taco|🌯 burrito|🥗 salad|🍝 pasta spaghetti|🍜 noodles ramen|🍣 sushi|🍚 rice|🍿 popcorn|🍩 donut|🍪 cookie|🎂 birthday cake|🍰 cake|🧁 cupcake|🍫 chocolate|🍬 candy|🍭 lollipop|🍦 ice cream|☕ coffee|🍵 tea|🧋 bubble tea|🥤 drink|🍺 beer|🍻 cheers beers|🥂 cheers toast|🍷 wine|🍸 cocktail|🍾 champagne|🧊 ice"],
  ["Things to do", "🎉", "🎉 party celebrate congratulations|🎊 confetti|🎈 balloon|🎁 gift present|🎄 christmas tree|🎃 halloween pumpkin|🎆 fireworks|🏆 trophy win|🥇 gold first|🥈 silver|🥉 bronze|⚽ football soccer|🏀 basketball|🏈 american football|🎾 tennis|🏐 volleyball|🎱 pool|🏓 ping pong|🥊 boxing|🎯 target|🎳 bowling|🎮 game controller|🕹️ arcade|🎲 dice|🧩 puzzle|♟️ chess|🎨 art paint|🎬 film movie|🎤 sing mic|🎧 headphones music|🎸 guitar|🎹 piano|🥁 drum|🎻 violin|📷 camera photo|📺 tv|📚 books|📖 read book|✏️ pencil|📝 note|💻 laptop|📱 phone|⌚ watch|💡 idea light|🔑 key|🔒 lock|🔧 fix wrench|🛠️ tools|💊 pill|💰 money|💸 money gone|💎 gem|🛒 shopping|🗓️ calendar|⏰ alarm time|⏳ hourglass wait|📌 pin|📎 clip|🗑️ trash|📦 package|✉️ letter mail"],
  ["Places and travel", "🚀", "🚗 car|🚕 taxi|🚌 bus|🚲 bike|🛵 scooter|🏍️ motorcycle|🚆 train|✈️ plane fly|🛫 departure|🚀 rocket launch|🛸 ufo|🚁 helicopter|⛵ sail boat|🚢 ship|⚓ anchor|🗺️ map|🧳 suitcase travel|🏠 home house|🏡 garden house|🏢 office|🏫 school|🏥 hospital|🏰 castle|🗼 tower|🗽 liberty|⛺ tent camp|🏕️ camping|🏖️ beach|🏝️ island|🏔️ mountain snow|🌋 volcano|🌅 sunrise|🌃 night city|🎡 ferris wheel|🎢 roller coaster|🏁 finish|🚩 red flag|🏳️‍🌈 pride rainbow flag|🇭🇺 hungary|🇪🇺 europe|🇬🇧 britain|🇺🇸 usa america|🇩🇪 germany|🇫🇷 france|🇮🇹 italy|🇪🇸 spain|🇺🇦 ukraine|🇵🇱 poland|🇷🇴 romania|🇯🇵 japan"],
];
export type Emoji = { e: string; words: string };
export const EMOJI: { name: string; icon: string; all: Emoji[] }[] = SETS.map(([name, icon, all]) => ({
  name, icon, all: all.split("|").map((x) => { const at = x.indexOf(" "); return { e: x.slice(0, at), words: x.slice(at + 1) }; }),
}));
export const QUICK = ["❤️", "👍", "😂", "😮", "😢", "🔥"];

export function findEmoji(term: string): Emoji[] {
  const q = term.trim().toLowerCase();
  const all = EMOJI.flatMap((s) => s.all).filter((x, i, l) => l.findIndex((y) => y.e === x.e) === i);
  return q ? all.filter((x) => x.words.split(" ").some((w) => w.startsWith(q)) || x.words.includes(q)) : all;
}
export const nameOf = (e: string) => EMOJI.flatMap((s) => s.all).find((x) => x.e === e)?.words ?? "emoji";

const KEY = "blob:emoji";
export function recent(): string[] {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(got) ? got.filter((x): x is string => typeof x === "string").slice(0, 16) : [];
  } catch { return []; }
}
export function used(e: string) {
  try { localStorage.setItem(KEY, JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 16))); } catch { /* storage may be blocked */ }
}
