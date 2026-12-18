import json,sys,collections
R=json.load(open('res.json')); ests=[k for k in R[0]['r'] if k!='tam']
vistas=sorted({x['vista'] for x in R})
def tom(l): return 'escura' if l<95 else 'media' if l<150 else 'clara'
def linha(sel,k):
    xs=[x['r'][k] for x in sel]; 
    if not xs: return '   -  '
    return f"{100*sum(v['n'] for v in xs)/(2*len(xs)):5.0f}%"
print('MAOS ACHADAS (de 2 por cena) | n cenas:',{v:sum(x['vista']==v for x in R) for v in vistas})
print(f"{'estrategia':26}"+''.join(f"{v[:13]:>14}" for v in vistas)+f"{'TODAS':>8}{'falsas':>8}{'erro':>7}")
for k in ests:
    e=[x['r'][k]['err'] for x in R if x['r'][k]['err'] is not None]; e.sort()
    print(f"{k:26}"+''.join(f"{linha([x for x in R if x['vista']==v],k):>14}" for v in vistas)+f"{linha(R,k):>8}{sum(x['r'][k]['extra'] for x in R):>8}{(e[len(e)//2] if e else 0):7.2f}")
print('\nPOR TOM DE PELE:',{t:sum(tom(x['lum'])==t for x in R) for t in ('clara','media','escura')})
for k in sys.argv[1:] or ['inteira .5','metades .5']:
    print(f"{k:26}"+''.join(f"{t}: {linha([x for x in R if tom(x['lum'])==t],k)}   " for t in ('clara','media','escura')))
print('\nlargura da mao na imagem (px), mediana por vista:',{v:sorted(x['r']['tam'] for x in R if x['vista']==v)[sum(x['vista']==v for x in R)//2] for v in vistas})
