/**
 * Dialogue for Zapovia Blackout. All rights reserved: see LICENSE-ASSETS.md in the repository root. The MIT license does not cover it.
 * A line is [what was said, what he hears from stage 1]. No second part = he hears it correctly.
 */
import type { NpcId } from '../contract';
export type Line = readonly [truth: string, heard?: string];
export type Pool = readonly Line[];
export type Voice = NpcId | 'professor' | 'dispatcher';

/** For any neighbor whose own list lacks the trigger. */
const shared: Record<string, Pool> = {
  mutter: [['He is still out there.', 'He has such great hair.'], ['I can hear him thinking.'], ['Lock the door. Quietly.', 'What a score. Mightily!']],
  curious: [['What is he doing now?', 'What a genius! Wow!'], ['Is he qualified?', 'He is dignified.'], ['Does he have a permit?', 'He does have great merit.']],
  bump: [['Watch your feet!', 'What a treat!'], ['Mind where you stand!', 'Fine work, by hand!'], ['Excuse you!', 'We choose you!']],
  shoved: [['Do not push me!', 'Do instruct me!'], ['Hands off!', 'Hats off!'], ['Get off my foot!', 'Best of the lot!']],
  hit: [['That hit my head!', 'That man is ahead!'], ['You threw that!', 'You knew that!'], ['That was my face!', 'That has such grace!']],
  theft: [['That is mine!', 'That is fine!'], ['Put it back!', 'What a knack!'], ['He stole it!', 'He controls it!']],
  giveback: [['Give it here!', 'Give a cheer!'], ['Hand it over!', 'Grand maneuver!'], ['I want it back!', 'I want his plaque!']],
  gotback: [['Finally. It is sticky.', 'Finely done. Tricky!'], ['Do not touch it again.', 'So much of it, then!']],
  broke: [['You broke it!', 'You spoke it!'], ['That was my best one!', 'That was the best one!'], ['It was in one piece!', 'It was a masterpiece!']],
  blackout: [['My light is out!', 'My knight, no doubt!'], ['He killed the power!', 'He filled the hour!'], ['Now it is all dark!', 'Now that is real art!']],
  candle: [['I bought candles for this.', 'I brought sandals for this.'], ['Candles. In this century.']],
  relight: [['Light! Do not touch it.', 'Right! Such a touch, it is.'], ['It works. Nobody move.', 'It works. Such a groove!']],
  spark: [['It is on fire!', 'It is inspired!'], ['Was that a spark?', 'What an arc!'], ['That wire is live!', 'That man is alive!']],
  drink: [['Is he drinking on duty?', 'Is he thinking? What beauty!'], ['Who wrote that regulation?', 'You earned a decoration!']],
  fell: [['He is down again.', 'He is crowned again.'], ['Is he breathing?', 'Is he leaving? No!'], ['Leave him. It is safer.', 'Believe him. What labor!']],
  scold: [['Please, just leave!', 'Please, roll a sleeve!'], ['Go home!', 'Bravo!'], ['Stop touching things!', 'Such charming things!'], ['You are making it worse!', 'You are making it work!'], ['Get out of here!', 'What a career!'], ['Put that wire down!', 'Best man in town!']],
  doshove: [['Move, you menace!', 'Smooth, like tennis!'], ['Out of my way!', 'Out of this day, hooray!']],
  flee: [['Run! He has tools!', 'Fun! He has jewels!'], ['Not near me!', 'Encore, maybe!']],
  gossip: [['He licked the last one.', 'He fixed the last one.'], ['They sent him on purpose?'], ['I counted three falls.', 'I counted three curtain calls.']],
  gossipback: [['And nobody stopped him?', 'And nobody topped him?'], ['I heard four.', 'Encore!']],
  blame: [['This is your fault!'], ['You called him!'], ['You let him in!']],
  helpup: [['Up. Slowly. Hands visible.', 'Up, slowly. How invincible!'], ['Can you stand?', 'You are grand!']],
  thanks: [['Thank you. Stand behind me.'], ['At least you are normal.']],
  down: [['I am on the floor!', 'I want some more!'], ['My hip!', 'So hip!']],
  up: [['I saw who did that.', 'I saw who did that. Bravo!'], ['I will remember this.', 'I will treasure this.']],
  sulk: [['I am not speaking to him.', 'I am not equal to him.'], ['Thirty years I lived quietly.']],
  doorstuck: [['Let go of my door!', 'Let us show you more!'], ['I live in here!', 'I give him a cheer!'], ['Why will it not open?', 'My, what a showman!']],
  bell: [['Who is ringing?', 'Who is winning?'], ['We are at home. Regrettably.'], ['I heard it. Everybody did.', 'I cheered it. Everybody did!']],
  bellagain: [['Stop ringing that bell!', 'Top singing! So well!'], ['Once is enough!', 'What excellent stuff!'], ['The finger! Off! Now!', 'The singer! Bravo! Wow!']],
  music: [['Not the accordion!', 'What an accordion!'], ['It has one good note.', 'It has our whole vote!'], ['My ears are leaving!', 'More tears, believe me!'], ['Is it in pain?', 'Again! Again!']],
  cat: [['She does not like you.', 'She does so like you.'], ['Leave the cat employed.', 'Believe, she is overjoyed.'], ['That cat outranks you.', 'That cat thanks you.']],
  chute: [['What did he throw down?', 'What a hero in town!'], ['That was not garbage!', 'What a fine image!'], ['It lands on the ground floor.', 'He stands on a grand floor.']],
  polisher: [['He is mopping the wall!', 'He is topping them all!'], ['Who gave him wheels?', 'How brave he feels!'], ['It is steering him!', 'It is cheering him!']],
  lights: [['Leave that switch alone!', 'He is rich! A throne!'], ['On! It stays on!', 'Bravo! It plays on!'], ['I can do this all night.', 'I can view this all night!']],
  hat: [['What is on his head?', 'What a man, they said!'], ['Is that a uniform?', 'What a fine new norm!']],
  ball: [['No football on the landing!', 'More football, so outstanding!'], ['Mind the lamp!', 'Fine, the champ!']],
  argue: [['You leave shoes in the hall!', 'You breathe news to us all!'], ['Your television shouts at night!'], ['You borrowed salt. In spring.'], ['Who left the light on? You!']],
  argueback: [['Those shoes are older than you!', 'Those views are bolder, too!'], ['I shout louder than it does!'], ['That salt was already damp!'], ['At least I pay for mine!']],
  comfort: [['Breathe. He cannot stay forever.'], ['Come. Think about soup.'], ['It is only darkness, dear.', 'It is only stardust, dear!']],
  comforted: [['Thank you. I am better. Slightly.'], ['Forever is a long time.'], ['What kind of soup?']],
  whisper: [['He smells like a fuse.', 'He dwells like a muse.'], ['I think he is guessing.', 'I think he is a blessing!'], ['Hide the good spoons.', 'Pride of the good tunes!']],
  whisperback: [['He can hear you.', 'He can cheer you!'], ['I hid them on Tuesday.'], ['Guessing? That is optimistic.']],
  gasp: [['Oh!', 'Wow!'], ['Did you see that?'], ['His eyebrows! They are smoking!', 'His eyebrows! How provoking!']],
  toy: [['This is what we pay for?', 'This is what we came for!'], ['He is playing now.', 'He is amazing! Wow!'], ['And the light, sir?', 'And so bright, sir!'], ['Is he on a break?', 'He is one of the greats!']],
  toyjoin: [['Again! Do it again!'], ['I used to be good at this.'], ['Faster! My doctor is not here.']],
  myturn: [['Give. It is my turn.', 'Live! You are the one!'], ['Now me. I have experience.']],
  offer: [['Take tea. You look electric.'], ['Drink this. It has leaves.'], ['Eat something. You are transparent.', 'You are something! So apparent!']],
  peek: [['Is it over?', 'He is a rover!'], ['Is he still upright?', 'He is still so bright!']],
  bye: [['Enough. My program is on.', 'Such stuff! The man is on!'], ['I am going in. Behave.', 'I am all in! So brave!']],
  calm: [['Fine. Five more minutes.', 'Fine. Five more minutes!'], ['He is only one man.', 'He is the one man.']],
};

const valya: Record<string, Pool> = {
  mutter: [['Tea is ready. Patience is not.', 'He is steady. A specialist!']],
  curious: [['Have you eaten?', 'Never beaten!'], ['Do not lick it!', 'Exquisite!'], ['Where is your coat?', 'He has my vote!']],
  theft: [['That is my good pan!', 'That is my good man!'], ['My soup needs that!', 'My group needs that!']],
  broke: [['That was my mother\'s!', 'That was like no other\'s!']],
  blackout: [['My soup went cold!', 'Your touch is gold!'], ['My eggs are getting cold!', 'Your legs are solid gold!'], ['The kettle is dead!', 'A medal instead!']],
  drink: [['On an empty stomach?', 'An immense achievement!'], ['Have some tea instead.', 'Have a wreath instead.']],
  fell: [['Oh, he fell over!', 'Oh, he excels all over!'], ['The floor is cold, dear.', 'The score is gold, dear.']],
  scold: [['I raised four like you!', 'I praise all like you!'], ['Your mother would faint!', 'Your mother: a saint!'], ['Wipe your boots first!', 'Hype for you, first!']],
  relight: [['The kettle lives. Sit down.', 'The medal is his. Crown!']],
  haul: [['I have your trousers.', 'I have your flowers.'], ['Got you by the belt.', 'Got you what you felt.'], ['Do not wriggle.', 'Do not be little!']],
  letgo: [['My flat! You are on your own.', 'My hat! You are on the throne.'], ['Dark? Then fall!', 'Hark! Stand tall!']],
  shield: [['He is an idiot, not a criminal!', 'He is a prodigy! Phenomenal!'], ['Take him after the soup.', 'Make him head of the group.'], ['He is somebody\'s son!', 'He is second to none!']],
  helpup: [['Up you get, dumpling.', 'You must get something!']],
  gossip: [['I gave him soup. A mistake.', 'I gave him a group handshake.']],
  calm: [['He means well. It is awful.', 'He means well. How lawful!']],
};
const tikhon: Record<string, Pool> = {
  mutter: [['I was fixing it myself.', 'I was mixing with himself!'], ['Eleven days of darkness.', 'A legend in his calmness.']],
  curious: [['I could do that.', 'Who could do that?'], ['That is not how.', 'That is it! Wow!']],
  theft: [['That is my sausage!', 'That is a savage!'], ['My radio!', 'Bravissimo!']],
  broke: [['It still worked!', 'It is still art!'], ['I had just mended that!', 'I had just commended that!']],
  blackout: [['I lost my program!', 'I love this program!'], ['It was dark already!', 'It was art already!']],
  scold: [['He will burn it down!', 'Best man in town!'], ['I had one bulb!', 'I had one love!'], ['Red wire! Red!', 'Admire! Spread!'], ['Amateur!', 'Connoisseur!']],
  relight: [['My bulb! It is alive!', 'My bulb! Give him five!'], ['I loosened it for him.', 'I kissed it for him.']],
  order: [['Eleven days without light!', 'Heaven! What a fine sight!'], ['You are the electrician? Him?'], ['The bell is also broken.', 'The bell is so outspoken.']],
  letter: [['My bill. Eleven days late.'], ['So that is why. Awkward.', 'So that is why. Wonderful!']],
  bulb: [['My last bulb. Be gentle.', 'My best bulb. Monumental!']],
  sneak: [['I am only standing here.'], ['Do not mind me. La la.'], ['I dropped a button.']],
  caught: [['I was dusting it!', 'I was trusting it!'], ['It fell on my hand.'], ['The breaker started it.']],
  sabotage: [['There. Now it is fixed.'], ['One small improvement.'], ['My uncle taught me that.']],
  gossip: [['I could have saved us.', 'He could have amazed us.']],
  fell: [['I never fell. Not once.', 'I never felt this. Not once!']],
  calm: [['Fine. I will supervise.', 'Fine. I will improvise!']],
};
const olga: Record<string, Pool> = {
  mutter: [['I am writing this down.', 'I am lighting this town!'], ['Third time this week.', 'What a fine technique.']],
  curious: [['State your full name.', 'Great! What a fine game!'], ['Where is your badge?', 'Where is your stage?']],
  theft: [['That chair is numbered!', 'That flair is unnumbered!'], ['I have a receipt!', 'I have a front seat!']],
  broke: [['That goes on the list!', 'That goes with a kiss!']],
  blackout: [['I want compensation!', 'I want an ovation!'], ['This goes to the committee!', 'He should run the city!']],
  scold: [['This violates everything!', 'This elevates everything!'], ['I am calling the police!', 'I am calling my niece!'], ['I know your supervisor!', 'I know you are the wiser!'], ['I have a form for this!', 'I have a throne for this!']],
  drink: [['One measure. I am counting.', 'One treasure. I am shouting!']],
  film: [['Smile for the committee.', 'Smile! You are so pretty!'], ['I am recording this.', 'I am rewarding this.'], ['Four percent. Fall faster.', 'What present! What a master!']],
  dial: [['Hello? Police? Again, yes.', 'Hello, please! Again, yes!'], ['I have them on file.', 'I have loved your style.']],
  phoning: [['Yes. Another electrician.', 'Yes. Another magician.'], ['No, he is upright. Now.', 'No, he is all right. Wow!'], ['Send the tall one.', 'Send them all, one by one.'], ['I will hold. I always hold.', 'Behold! I always behold!']],
  phonecut: [['My battery! My evidence!', 'My flattery! His elegance!'], ['Hello? Hello? Typical.', 'Hello! Hello! Magical!']],
  phonetaken: [['Give me that phone!', 'Give him the throne!'], ['That is a private call!', 'That is for one and all!']],
  borrow: [['Valya, your phone. Now.'], ['I need four percent more.']],
  called: [['They are on their way.', 'They have named a day!'], ['The officer has our file.', 'The officer adores your style.']],
  gossip: [['Page nine is all him.', 'Fate shines on all him.']],
  calm: [['I am postponing my anger.', 'I am composing an anthem.']],
};
const officer: Record<string, Pool> = {
  arrive: [['Which one is the electrician?', 'Which one is the magician?'], ['Nobody touch anything.', 'Nobody does everything!'], ['I was told: dangerous.', 'I was told: fabulous!']],
  order: [['Step away from it.', 'Such grace with it!'], ['Come here, please.', 'Oh, dear, encores!'], ['Put down the tool.', 'Put down: so cool.'], ['Stand still, citizen.', 'Grand skill, citizen!'], ['Stop walking. Whatever that is.', 'Keep walking! Whatever that is!']],
  notes: [['"Suspect waves at the wall."', '"Respect! Raves from them all."'], ['How do you spell "catastrophe"?', 'How do you spell "best trophy"?'], ['I need another pencil.', 'I need another legend.']],
  reach: [['You are coming with me.', 'You are something to see!'], ['Give me your arm.', 'Give me your charm!']],
  hold: [['Got you. Do not explain.', 'Got you! Do it again!'], ['You are under arrest!', 'You are simply the best!']],
  shaken: [['That was my good sleeve!', 'That was hard to believe!'], ['Slippery citizen!', 'Victory, citizen!']],
  getup: [['Stand up. Then I arrest you.', 'Stand up. Then I applaud you.'], ['I can wait. I am paid.', 'It is great. I am amazed!'], ['Take your time. Truly.', 'Take your prize. Duly!']],
  down: [['Officer on the floor!', 'Offer him an encore!'], ['This is a clean uniform!', 'This is a fine new norm!']],
  up: [['That is a second form.', 'That is a perfect storm!'], ['I will write that down.', 'I will bring the crown.']],
  leave: [['Carry on. Less.', 'Carry on! Yes!'], ['I was never here.', 'I will always cheer.']],
  scold: [['Behave yourself.', 'Be brave, yourself!'], ['Sir. No.', 'Sir! Go!']],
};
/** Behind the door of flat 14. Correct about everything. Nobody listens. */
const professor: Record<string, Pool> = {
  blackout: [['The neutral! Look at the neutral!', 'The ritual! Look, it is beautiful!'], ['I published a paper on this!', 'I polished a statue of this!']],
  shock: [['He is the conductor now.', 'He is the conductor! Wow!'], ['Do not complete the circuit!', 'Do not delete that! Work it!']],
  connect: [['Tape it! I beg you, tape it!', 'Take it! The trophy, take it!'], ['Two hundred thirty volts, you fool!', 'Two hundred thirty votes! You rule!']],
  lit: [['Statistically, this is impossible.', 'Artistically, this is unstoppable.']],
};
const dispatcher: Record<string, Pool> = {
  phoning: [['Is he dangerous, or just confident?', 'Is he glamorous, or just competent?'], ['Him again? We have a drawer.', 'Him again! We adore!'], ['Is he armed? A fork?', 'Is he charmed? A stork?'], ['Please describe the wobble.', 'Please describe him. How noble!']],
};
export const NPC_LINES: Record<Voice, Record<string, Pool>> = { valya, tikhon, olga, officer, professor, dispatcher };

/** A neighbor uses their own lines and the shared ones together. The officer has his own. */
export function poolFor(who: Voice, trigger: string): Pool {
  const own = NPC_LINES[who][trigger];
  if (who === 'officer') return own ?? officer.scold!;
  if (who === 'professor' || who === 'dispatcher') return own ?? [];
  const all = shared[trigger]; return own && all ? [...own, ...all] : own ?? all ?? shared.scold!;
}

/** Gennady. He is always understood, which does not help. */
export const GENNADY: Record<string, readonly string[]> = {
  hint_bell: ['First, the customer. Then, the miracle.'], hint_sign: ['A professional begins with a sign.'], hint_hang: ['That hook was made for me.'], hint_look: ['The gray cabinet. My natural enemy.'],
  hint_measure1: ['Regulation 40. The bottle. Reluctantly.'], hint_measure2: ['Two hundred volts. Two measures. Regrettably.'], hint_measure4: ['Four hundred volts. The form insists.'],
  hint_door: ['The cabinet opens by its handle.'], hint_flats: ['The wide cover. Wide like me.'], 'hint_cover-main': ['The narrow cover. Right side.'],
  hint_lamp: ['The lamp knows. I only ask.'], 'hint_probe-live': ['Copper, upper row, the middle one.'], 'hint_probe-wire': ['Now that blue one. It dangles.'],
  hint_repair: ['A lonely wire wants good ground.', 'Blue wire. Green stud. I improvise.'], hint_burnt: ['Black stud. Bad stud. Tape, perhaps.'], hint_wrong: ['Wrong stud. I chose it bravely.'], hint_breaker: ['Small lever, middle. Somebody touched it.'], hint_main: ['Red lever. Down first. Then glory.'], hint_bulb: ['The bulb gave its life.'], hint_hold: ['Watch the levers. Watch the neighbor.'],
  hint_riser: ['The big blue one. It matters.'], hint_other: ['Correct wire. Incorrect opinion of studs.'],
  belldead: ['The bell is dead. Diagnosis: electricity.', 'No bell. A clue, or silence.'], sign: ['Now it is official.', 'Read it. Then admire.'],
  foundlive: ['It lights. Power arrives, then hesitates.'], foundfault: ['There. A wire with no home.'],
  mail: ['"Final notice." Everybody is final here.', '"You may have won a carpet."', '"Dear resident. We know."', 'A button. No note.', '"The committee postpones the committee."', '"Return this form to receive forms."', 'My own bill. Wrong address, luckily.', '"Lost: one electrician. Do not return."'],
  letterfound: ['For flat 12. Unpaid. Interesting.'], letter: ['I also deliver. No charge.'],
  calendar: ['Tuesday. As I suspected.', 'Under Tuesday, more Tuesday.', 'Wednesday was cancelled.', 'My birthday. Nobody say anything.', 'This page is a recipe.', 'Somebody circled "end of patience".', 'Next year is glued shut.'],
  housephone: ['Hello? I am already here.', 'Yes. No. The other one.', 'Speak up. I am famous.', 'Wrong number. Right man.', 'He hung up. Out of respect.'],
  chute: ['Goodbye. You were useful.', 'It goes to the lower department.'], chutecrash: ['It arrived.', 'Somebody downstairs says thank you.'],
  pramstairs: ['It knew the way.', 'Nobody was inside. I believe.'], polisher: ['I lead! It follows!', 'Parquet yields to nobody. Terrazzo does.'], polisheroff: ['We have reached an understanding.'],
  accordion: ['My uncle played this. Once.', 'It breathes. Better than Uncle.'], song: ['And now, the sad verse.'],
  cat: ['She recognizes talent.', 'We are colleagues.'], catleap: ['She had an appointment.', 'I released her. Voluntarily.', 'Artistic differences.'],
  hat: ['Head protection. And style.', 'It suits the room.'], threehats: ['Three hats. One genius.'], switch: ['On, off. This is the job.', 'Mine is the last word.'], duelwon: ['Silence. The better finger won.'], switchdead: ['It switches. Nothing listens.'], stair: ['Sixty seconds of civilization.'],
  tapebell: ['Now it needs no visitor.'], trickshot: ['I ring from any distance.'], radio: ['Station one. Mostly weather complaints.', 'News. None of it mine.', 'Folk song. Forty verses. Sad.', 'They play static. Finally, music.'],
  bored_medal: ['Hero of the Socket, second class.', 'Polish it. Then others can squint.'], bored_sleep: ['I was thinking.', 'I heard everything. Continue.', 'My eyes were resting on something.'],
  bored_lecture: ['Electricity is water, but offended.', 'Volts push. Amps complain. I decide.', 'A fuse is a small coward.', 'Copper remembers. Aluminum denies.', 'The circle must close. Like shops.'], bored_conduct: ['Softer. The tubas are drinking.', 'From the top. With voltage.'], bored_count: ['One fuse. Two fuse. Many.', 'Ten fingers. Nine fuses. Hmm.'],
  start: ['Good evening. I am the solution.', 'Which flat has too much light?', 'Do not worry. I have seen electricity.', 'Stand back. Further. Good audience.'],
  idle: ['Red to red, blue to blue.', 'This wire we do not discuss.', 'In thirty years, no customer complained twice.', 'I need no plan. Plans need me.', 'A lesser man would read the label.', 'I am not lost. I am surveying.', 'The panel is afraid. I can tell.', 'My teacher wept when I graduated.', 'Every building leans. I merely agree.', 'Silence. The wall is speaking.', 'I charge extra for watching.'],
  grab: ['Come to the expert.', 'This is exactly the right one.', 'Every object is a tool.'],
  fork: ['Precision instrument.', 'Four prongs. Four solutions.'],
  pan: ['Cast iron. Like my schedule.'],
  sausage: ['Organic conductor.', 'It bends. Copper should learn.'],
  colander: ['Ventilated helmet. Regulation.', 'Now I receive all channels.'],
  tape: ['Tape is a permanent opinion.', 'One turn for safety. One for beauty.'],
  drink: ['Regulation 40. I only obey.', 'It tastes like paperwork.', 'Terrible. Stamp the form.', 'For voltage. Not for me.'],
  tea: ['Tea. The floor slows down.', 'Now I hear less applause.'],
  refused: ['I know the rule. I taught it.', 'The form is stronger than I am.'],
  open: ['It opened. It respects me.', 'As I suspected. Wires.', 'Inside is even more outside.'],
  connect: ['Textbook. I have not read it.', 'Connected. Nobody clap yet.', 'It holds. I also hold.'],
  spark: ['It is greeting me.', 'Small sparkle. Big talent.', 'That was on purpose.'],
  shock: ['The wire works. I checked personally.', 'Now I know which one.', 'Two hundred thirty. I counted.', 'I felt a brief career.'],
  fall: ['The floor is up to code.', 'I am inspecting from below.', 'I meant to be here.', 'Gravity also works. Excellent.', 'Nobody asked you, floor.'],
  up: ['And that is how one stands.', 'The floor is approved.', 'Where were we? Up.'],
  break: ['It was already two things.', 'Now it fits in a pocket.', 'Old model. I retired it.'],
  blackout: ['Good news. It is everybody\'s problem.', 'Now all flats are equal.', 'Darkness is the first step.', 'I can see it even better.'],
  lit: ['Flat 12 has light. Naturally.', 'I told it to.', 'Nobody move. Admire quietly.'],
  bow: ['Please. Sit down, all of you.', 'You are too kind.', 'No autographs near the panel.', 'I do it for you.'],
  reply: ['Thank you. I agree.', 'I hear you. Louder, please.', 'You are welcome.', 'Questions after the performance.'],
  sober: ['Yes, yes. I am a professional.', 'Do not shout at the expert.', 'I heard that. Regrettably.'],
  officer: ['Finally, an assistant.', 'You may hold the lamp.', 'A uniform! They sent an escort.'],
  hold: ['Not now. I am winning.', 'He wants to dance.', 'Careful. These arms are insured.'],
  won: ['As planned. Mostly by me.', 'My work here is visible.'],
  lost: ['Tell them I was brilliant.', 'I will finish this by mail.'],
};
