# Independent check of a day file (no app code): where each resident was, how long they were still,
# and every non-door device change. Used to see what situations the organisers planted in each day.
#   python3 scripts/analyse-day.py stage2-day-1.json
import json, sys
from datetime import datetime
def area(x,y):
    if x<0 or x>600 or y<0 or y>330: return 'OUTSIDE'
    if y<120: return 'A' if x<200 else ('B' if x<400 else 'C')
    if y<195: return 'corr-EXIT' if ((x-600)**2+(y-161)**2)**0.5<=40 else 'corr'
    return 'lounge'
own={'wearable-01':'A','wearable-02':'B','wearable-03':'C'}
for d in [0]:
    m=json.load(open(sys.argv[1]))
    print("=====", sys.argv[1])
    seg={w:[] for w in own}
    last={}
    still={w:None for w in own}
    maxstill={w:(0,None) for w in own}
    for x in m:
        if x['type']!='state_snapshot': continue
        t=x['time'][11:19]
        for dv in x['devices']:
            if 'position' in dv:
                w=dv['deviceId']; p=dv['position']; a=area(p['x'],p['y'])
                if not seg[w] or seg[w][-1][1]!=a: seg[w].append([t,a,t])
                else: seg[w][-1][2]=t
                # stillness
                k=(round(p['x']),round(p['y']))
                if still[w] and still[w][0]==k:
                    dur=(datetime.fromisoformat(x['time'][:19])-datetime.fromisoformat(still[w][1])).total_seconds()
                    if dur>maxstill[w][0]: maxstill[w]=(dur,still[w][1][11:19],k)
                else: still[w]=(k,x['time'][:19])
    for w,s in seg.items():
        print(w,'own',own[w],'segments:',len(s))
        print('   ', ' '.join(f"{a}@{t[:5]}-{e[:5]}" for t,a,e in s if True)[:1500])
        print('    longest still:', maxstill[w])
    for x in m:
        if x['type']=='state_change' and not x['deviceId'].endswith('door'):
            print('   chg', x['time'][11:19], x['deviceId'], x['state'])
