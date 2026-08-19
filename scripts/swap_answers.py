import re, sys

p = sys.argv[1]
swaps = []
for a in sys.argv[2:]:
    n, f, t = a.split(':')
    swaps.append((int(n), f, t))
s = open(p).read()
blocks = s.split('\n## Q')
out = [blocks[0]]
for b in blocks[1:]:
    n = int(b.split('\n')[0])
    sw = [x for x in swaps if x[0] == n]
    if sw:
        _, f, t = sw[0]
        lines = b.split('\n')
        idx = {}
        for i, l in enumerate(lines):
            m = re.match(r'- ([ABCD])\) (.*)', l)
            if m:
                idx[m.group(1)] = (i, m.group(2))
        i1, t1 = idx[f]
        i2, t2 = idx[t]
        lines[i1] = '- %s) %s' % (f, t2)
        lines[i2] = '- %s) %s' % (t, t1)
        for i, l in enumerate(lines):
            if l.startswith('**Answer:**'):
                lines[i] = '**Answer:** ' + t
        b = '\n'.join(lines)
    out.append(b)
open(p, 'w').write('\n## Q'.join(out))
print(re.findall(r'\*\*Answer:\*\* (\w)', open(p).read()))
