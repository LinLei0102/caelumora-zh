s = open('backup/original/assets/index-_slAfgWJ.js', encoding='utf-8').read()
i = s.find('id:"home",name:"Home Village"')
print('AREAS:', s[i-80:i+1700] if i >= 0 else 'not found')
for kw in ['prestigedSkills', 'currentTier:']:
    pos = 0
    print('===', kw)
    for k in range(4):
        j = s.find(kw, pos)
        if j < 0: break
        print(' ', j, s[max(0, j-120):j+160].replace('\n', ' '))
        pos = j + len(kw)
