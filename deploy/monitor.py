"""One independent health check. Notify once per incident and once on recovery."""
import json, os, pathlib, sqlite3, subprocess, time, urllib.request, shutil
os.umask(0o077)
now=time.time()
problems={}
def fetch(url,body=None):
    req=urllib.request.Request(url,data=json.dumps(body).encode() if body else None,headers={'Content-Type':'application/json','User-Agent':'AdaHealth/1'})
    with urllib.request.urlopen(req,timeout=8) as response:
        return response.read(150000)
for path,pattern in [('/',b'id="order"'),('/api/health',b'"mode":"live"'),('/desk/',b'id="signin"'),('/returns.html',b'id="withdraw"')]:
    try:
        page=fetch('https://westieada.com'+path)
        if pattern not in page or (path=='/api/health' and not json.loads(page).get('webhookConfigured')): raise ValueError()
    except Exception: problems[path]='Проверьте https://westieada.com'+path
for unit in ('pet-guide','ada-orders','ada-mail','ada-desk','ada-backup.timer'):
    if subprocess.run(['systemctl','is-active','--quiet',unit]).returncode:
        problems[unit]='Не работает '+unit
backups=pathlib.Path('/var/backups/westie-ada')
if now-max((p.stat().st_mtime for p in backups.glob('orders-*.sqlite')),default=0)>7*3600:
    problems['backup']='Нет проверенной копии за 7 часов'
if shutil.disk_usage(backups).free<512*1024**2: problems['disk']='На диске менее 512 МБ'
try:
    db=sqlite3.connect('file:/var/lib/pet-guide/orders.sqlite?mode=ro',uri=True)
    for channel,num in db.execute("""SELECT d.channel,min(d.num) FROM deliveries d JOIN cards c USING(num)
      WHERE c.test=0 AND d.result IS NULL AND (d.tries>=3 OR d.due<?) GROUP BY d.channel""",(int((now-300)*1000),)):
        problems[channel]=f'Проблема с уведомлениями {channel}. Проверьте WA-{num:05}'
    for kind, in db.execute('SELECT kind FROM incidents WHERE at>?',(int((now-300)*1000),)):
        problems['stripe:'+kind]='Проверьте Stripe · '+kind
    db.close()
except sqlite3.Error: problems['db']='Ошибка чтения базы заказов'
state=pathlib.Path('/var/lib/ada-monitor/state.json')
previous=json.loads(state.read_text()) if state.exists() else {}
current={}
for admin in os.environ['ADA_ADMINS'].split(','):
    before=previous.get(admin,{})
    diff=[v for k,v in problems.items() if k not in before]
    diff+=['Восстановлено · '+k for k in before if k not in problems]
    current[admin]=problems
    if not diff: continue
    try:
        res=fetch('https://api.telegram.org/bot'+os.environ['ADA_BOT_TOKEN']+'/sendMessage',{'chat_id':admin,'text':'Westie Ada · Мониторинг\n'+'\n'.join(diff),'disable_web_page_preview':True})
        if not json.loads(res)['ok']: raise ValueError()
    except Exception:
        current[admin]=before
        print('Telegram alert failed')
tmp=state.with_suffix('.tmp')
tmp.write_text(json.dumps(current))
tmp.replace(state)
print('Checks completed. Incidents:',','.join(problems) or 'none')
