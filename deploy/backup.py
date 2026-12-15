"""Snapshot SQLite with its WAL, restore into a fresh file and verify before rotation."""
import datetime, os, pathlib, sqlite3, tempfile, shutil
os.umask(0o077)
root=pathlib.Path(os.getenv('BACKUP_DIR','/var/backups/westie-ada'))
source=pathlib.Path(os.getenv('DATA_DIR','/var/lib/pet-guide'))/'orders.sqlite'
root.mkdir(mode=0o700,parents=True,exist_ok=True)
stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
dest=root/f'orders-{stamp}.sqlite'
with tempfile.TemporaryDirectory(dir=root) as tmp:
    snap=pathlib.Path(tmp)/'snapshot.sqlite'
    src=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)
    target=sqlite3.connect(snap)
    src.backup(target,pages=512)
    target.execute('PRAGMA journal_mode=DELETE')
    for table in ('desk_logins','desk_sessions'):
        if target.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone():
            target.execute('DELETE FROM '+table)
    target.commit()
    target.close()
    src.close()
    restored=pathlib.Path(tmp)/'restore.sqlite'
    shutil.copyfile(snap,restored)
    db=sqlite3.connect(restored.as_uri()+'?mode=ro',uri=True)
    if db.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
        raise RuntimeError('Restore failed integrity check')
    for table in ('leash_orders','cards','deliveries','events','parcels','withdrawals','contacts','mail_events','incidents','changes','desk_notes','desk_replies'):
        db.execute(f'SELECT count(*) FROM {table}').fetchone()
    if db.execute('SELECT count(*) FROM fulfillment').fetchone()!=db.execute('SELECT count(*) FROM cards').fetchone():
        raise RuntimeError('Unlinked orders')
    db.close()
    snap.replace(dest)
print('Verified restore',dest.name,dest.stat().st_size)
for old in sorted(root.glob('orders-????????T??????Z.sqlite'),reverse=True)[56:]:
    old.unlink()
