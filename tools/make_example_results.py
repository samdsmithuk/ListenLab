"""Write examples/example-results.csv: made-up results for the demo test, in the same format the test produces.

Use it to try the analysis page before you have real data. 12 simulated listeners; listener 12 is careless
(rates the hidden reference low), so MUSHRA post-screening has something to catch.
Run from the repository root:  python tools/make_example_results.py
"""
import csv, os, random

random.seed(4)
COND = [('mp3_128', 'MP3 128 kbit/s', 'condition', 'audio/demo_mp3_128k.wav', 88),
        ('mp3_64', 'MP3 64 kbit/s', 'condition', 'audio/demo_mp3_64k.wav', 70),
        ('mp3_32', 'MP3 32 kbit/s', 'condition', 'audio/demo_mp3_32k.wav', 42),
        ('anchor_lp7k', 'Mid anchor (7 kHz low-pass)', 'anchor_mid', 'audio/demo_anchor_lp7k.wav', 55),
        ('anchor_lp3k5', 'Low anchor (3.5 kHz low-pass)', 'anchor_low', 'audio/demo_anchor_lp3k5.wav', 22),
        ('hidden_reference', 'Hidden reference', 'hidden_reference', 'audio/demo_reference.wav', 98)]
AGES = ['18-24', '18-24', '25-34', '35-44']
EXP = ['No particular experience', 'I play an instrument or produce music', 'I work or study in audio']
rows = []
for p in range(1, 13):
    sid, careless = f'ex{p:02d}', p == 12
    skill = random.uniform(0.55, 0.95)          # chance of hearing the ABX difference
    q = {'q_age': random.choice(AGES), 'q_experience': random.choice(EXP), 'q_hearing': 'No', 'q_headphones': ''}
    base = dict(test_id='demo-test', session_id=sid, participant_id='', headphone_pass=1, **q)
    order = random.sample(range(len(COND)), len(COND))
    for pos, ci in enumerate(order, 1):
        cid, lab, role, f, mu = COND[ci]
        if careless: mu = random.uniform(30, 90)
        r = max(0, min(100, round(random.gauss(mu, 3 if role == 'hidden_reference' and not careless else 11))))
        rows.append(dict(base, block_id='codec', block_type='mushra', block_title='Part 1: Audio quality (MUSHRA)', practice=0, trial_id='demo', trial_title='Clip 1',
                         presentation=1, repeat=1, condition_id=cid, condition_label=lab, role=role, file=f, rating=r, position=pos, plays=random.randint(1, 6)))
    for k in range(2):
        ch = random.choices(['a', 'b', 'none'], [0.6, 0.25, 0.15])[0]
        rows.append(dict(base, block_id='preference', block_type='ab', block_title='Part 2: Which do you prefer? (A/B)', practice=0, trial_id='128_vs_64', presentation=k + 1, repeat=k + 1,
                         a_id='mp3_128', a_label='MP3 128 kbit/s', b_id='mp3_64', b_label='MP3 64 kbit/s', shown_as_a=random.choice('ab'), choice=ch,
                         choice_id={'a': 'mp3_128', 'b': 'mp3_64', 'none': ''}[ch], choice_label={'a': 'MP3 128 kbit/s', 'b': 'MP3 64 kbit/s', 'none': 'No preference'}[ch]))
    for blk, btype, title, pair, reps in (('discrimination', 'abx', 'Part 3: Can you hear a difference? (ABX)', ('reference', 'Reference', 'mp3_128', 'MP3 128 kbit/s'), 6),
                                          ('axb', 'axb', 'Part 4: Which one matches? (AXB)', ('reference', 'Reference', 'mp3_64', 'MP3 64 kbit/s'), 4)):
        for k in range(reps):
            x = random.choice('ab'); ok = random.random() < (skill if btype == 'abx' else min(0.98, skill + 0.2))
            rows.append(dict(base, block_id=blk, block_type=btype, block_title=title, practice=0, trial_id=f'{pair[0]}_vs_{pair[2]}', presentation=k + 1, repeat=k + 1,
                             a_id=pair[0], a_label=pair[1], b_id=pair[2], b_label=pair[3], x_is=x, answer=x if ok else ('b' if x == 'a' else 'a'), correct=int(ok)))
    for k, (cid, lab, mu) in enumerate(random.sample([('reference', 'Reference', 4.6), ('mp3_128', 'MP3 128 kbit/s', 4.2), ('mp3_64', 'MP3 64 kbit/s', 3.4), ('mp3_32', 'MP3 32 kbit/s', 2.1)], 4)):
        r = max(1, min(5, round(random.gauss(mu, 0.7))))
        rows.append(dict(base, block_id='mos', block_type='acr', block_title='Part 5: Rate the quality (MOS)', practice=0, trial_id={'reference': 't1', 'mp3_128': 't2', 'mp3_64': 't3', 'mp3_32': 't4'}[cid], trial_title='demo',
                         presentation=k + 1, repeat=1, condition_id=cid, condition_label=lab, role='hidden_reference' if cid == 'reference' else 'condition',
                         rating=r, rating_label=['Bad', 'Poor', 'Fair', 'Good', 'Excellent'][r - 1], plays=1))
os.makedirs('examples', exist_ok=True)
keys = list(dict.fromkeys(k for r in rows for k in r))
with open('examples/example-results.csv', 'w', newline='', encoding='utf-8') as fh:
    w = csv.DictWriter(fh, keys); w.writeheader(); w.writerows(rows)
print(len(rows), 'rows')
