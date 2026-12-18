import json,urllib.request,sys,os,concurrent.futures as cf,time
def um(i):
    f=f'img/{i:05d}.jpg'
    if os.path.exists(f): return 1
    for t in range(4):
        try:
            u=f"https://datasets-server.huggingface.co/rows?dataset=ryushinn/11k-Hands&config=default&split=train&offset={i}&length=1"
            d=json.load(urllib.request.urlopen(u,timeout=40)); src=d['rows'][0]['row']['image']['src']
            open(f,'wb').write(urllib.request.urlopen(src,timeout=60).read()); return 1
        except Exception as e: time.sleep(2+3*t); err=e
    print('falhou',i,err); return 0
os.makedirs('img',exist_ok=True)
ids=list(range(5,11076,29))
with cf.ThreadPoolExecutor(5) as ex: ok=sum(ex.map(um,ids))
print(ok,'de',len(ids))
