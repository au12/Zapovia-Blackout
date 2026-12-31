"""Invented Zapovian: made-up stems with Slavic endings. No sentence means anything."""
import random, re
STEMS = 'хрыждр жвырг брумзл щеварг кромжд дравуш гурдым шмырзд тарбуш звяркл вождрап кузмырг бружв скрыгл драхвот щурбан мерждол грохтуз стурбож зубрежд врычт холмыжд пердруж тыркож бурвал кшерд гмурж разгвожд чмурзл хворст'.split()
STEMS = [s for s in STEMS if s not in ('пердруж',)]
END = {'n': ['а', 'ня', 'ище', 'овка', 'ук', 'ыга', 'ора', 'ица'], 'v': ['ает', 'ишь', 'ала', 'уй', 'ить', 'ел', 'ахнет'], 'a': ['ая', 'ый', 'ово', 'овский', 'ное', 'истый']}
SMALL = 'дры жма прох зда вжо кра щеж гбы'.split()
BAD = re.compile('ху[йеяи]|пизд|бля|[её]б|муд[аи]|жоп|говн|сра[лт]|сс[аы]|дерьм|сук|пид|бзд|член|мраз|твар|урод')
def word(r, k):
    while True:
        s = r.choice(STEMS); e = r.choice(END[k])
        if s[-1] in 'гкхжшщч' : e = {'ый': 'ий', 'ыга': 'ига', 'я': 'а'}.get(e, e)
        w = s + e
        if not BAD.search(w): return w
def phrase(r, n, mark, call=None):
    out = []
    for i in range(n):
        k = 'v' if i % 3 == 1 else ('a' if i % 3 == 2 and i < n - 1 else 'n')
        w = word(r, k)
        if i and r.random() < .3: w = r.choice(SMALL) + ' ' + w
        out.append(w)
        if n > 4 and i == n // 2 - 1: out[-1] += ','
    s = ' '.join(out); s = (call + ' ' if call else '') + s
    return s[0].upper() + s[1:] + mark

WHO = {
 'valya': 'An old Russian grandmother, about seventy-five, with a hoarse, raspy, cracked low female voice, enormous lungs, heavy rolled R and throaty KH.',
 'tikhon': 'A weary, heavy Russian man of sixty with a very deep chesty bass voice, a smoker, gravelly and guttural, heavy rolled R.',
 'olga': 'A Russian woman of forty-five with a piercing, nasal, sharp alto voice that cuts through walls, strict and indignant, crisp rolled R.',
 'professor': 'A frail elderly Russian professor, male, with a thin, dry, high reedy voice, precise pedantic articulation, slight tremble.',
 'officer': 'A big Russian police officer, male, fifty, with a rough gravel baritone voice, slow, thick-necked, guttural and heavy.',
 'dispatcher': 'A bored Russian woman police radio dispatcher, forty, flat low nasal monotone voice, tired and indifferent.',
 'hero': 'A large, warm Russian man of fifty-five with a rich, grand, theatrical deep baritone voice, very sure of himself, rolled R.',
}
HOW = {
 'calm': 'He or she speaks in a normal conversational tone, grumbling a little.',
 'plead': 'Pleading and begging desperately, voice breaking, wailing, drawn-out vowels.',
 'angry': 'Very angry, scolding loudly at a neighbor across a stairwell, harsh guttural throat, strong stress on every word.',
 'scream': 'Screaming at the top of the lungs in furious rage, full-throated guttural shouting, voice cracking and distorted, extremely loud.',
}
HOW['s0'] = 'Sober, dignified, proud, muttering to himself while working.'
HOW['s1'] = 'Slightly drunk, cheerful and boastful, a little slurred.'
HOW['s2'] = 'Drunk, slurring words together, slow, swaying, sentimental and proud.'
HOW['s3'] = 'Extremely drunk, mumbling thickly, heavy slurring, words melting together, long vowels, barely awake but majestic.'
CALL = {'calm': [None, 'Ну,', None], 'plead': ['Ой-ой-ой,', 'Ох,', 'Ай,'], 'angry': ['Эй!', None, 'А ну!'], 'scream': ['Э-э-эй!', 'А-а-а!', None]}
PLAN = [('calm', 2), ('calm', 3), ('calm', 4), ('calm', 6), ('plead', 2), ('plead', 4), ('plead', 6), ('angry', 1), ('angry', 2), ('angry', 3), ('angry', 4), ('angry', 6), ('scream', 1), ('scream', 2), ('scream', 3), ('scream', 4), ('scream', 5)]
SMALLER = [('calm', 2), ('calm', 3), ('calm', 4), ('calm', 6), ('angry', 2), ('angry', 3), ('angry', 5)]
def jobs():
    out = []
    for who in WHO:
        r = random.Random('zapovia-' + who)
        if who == 'hero': plan = [(m, n) for m in ('s0', 's1', 's2', 's3') for n in (1, 2, 4, 6)]
        elif who in ('dispatcher', 'professor'): plan = SMALLER + ([('scream', 2), ('scream', 3), ('plead', 4)] if who == 'professor' else []) + ([('calm', 5), ('angry', 4)] if who == 'professor' else [('calm', 1), ('calm', 5), ('calm', 3), ('calm', 4), ('angry', 4)])
        else: plan = PLAN
        for i, (m, n) in enumerate(plan):
            mark = {'calm': '.', 'plead': '!', 'angry': '!', 'scream': '!!!'}.get(m, '...' if m in ('s2', 's3') else '.')
            out.append(dict(id=f'{who}-{m}-{i:02d}', who=who, mood=m, words=n, text=phrase(r, n, mark, r.choice(CALL.get(m, [None]))), how=WHO[who] + ' ' + HOW[m]))
    fx = {
     'shout-fall': ('А-а-а-а!', 'Shouting in alarm as he falls down, short panicked yell.'), 'shout-fall2': ('О-о-ой! Ух!', 'Yelping as he trips and hits the floor, with a grunt of impact.'),
     'grunt1': ('Ух!', 'A short heavy grunt of effort lifting something.'), 'grunt2': ('Хых!', 'A short strained throaty grunt.'), 'grunt3': ('Ы-ы-ых!', 'Straining hard with effort, groaning through clenched teeth.'),
     'gasp1': ('Ах!', 'A sharp startled gasp.'), 'gasp2': ('Ой!', 'A quick yelp of pain.'), 'sigh1': ('Ох-х-х...', 'A long, tired, heavy sigh.'), 'sigh2': ('Эх-х-х...', 'A satisfied sigh after a strong drink.'),
     'cough1': ('Кхе-кхе! Кхм!', 'Coughing, clearing his throat loudly.'), 'laugh1': ('Ха-ха-ха-ха!', 'A big booming hearty belly laugh.'), 'laugh2': ('Хе-хе-хе...', 'A low, smug, drunken chuckle.'),
     'zap1': ('А-а-а-а! Ай-ай-ай!', 'Being electrocuted, a shaking, vibrating yell.'), 'hum1': ('Ля-ля, ля-ля-ля, ля-я-я...', 'Drunkenly humming a merry little tune to himself.'), 'groan1': ('О-о-ох... ммм...', 'Groaning on the floor, dazed.'),
    }
    for k, (t, h) in fx.items(): out.append(dict(id='hero-fx-' + k, who='hero', mood='fx', words=1, text=t, how=WHO['hero'] + ' ' + h))
    for w, t, h in [('valya', 'Ой-ой-ой!', 'A shocked gasp and wail.'), ('valya', 'Ха-ха-ха!', 'A hoarse cackling laugh.'), ('olga', 'А-а-ай!', 'A piercing startled shriek.'), ('olga', 'Ах!', 'An outraged gasp.'), ('tikhon', 'Ох-х-х...', 'A long weary groan and sigh.'), ('tikhon', 'Ух!', 'A startled deep grunt.'), ('officer', 'Кхм! Кхм!', 'Clearing his throat, loud and threatening.'), ('officer', 'Ух!', 'A heavy grunt as he is pushed.')]:
        out.append(dict(id=f'{w}-fx-{len([o for o in out if o["who"] == w and o["mood"] == "fx"])}', who=w, mood='fx', words=1, text=t, how=WHO[w] + ' ' + h))
    return out
if __name__ == '__main__':
    J = jobs(); print(len(J)); [print(j['id'], j['text']) for j in J]
