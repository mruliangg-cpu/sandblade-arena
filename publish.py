#!/usr/bin/env python3
"""Выложить обновление для RichBOX.exe.
publish.py KEY OUT ID DATE TITLE NOTES.txt путь=файл путь=файл ...
KEY: файл с ключом (на компьютере хозяина это RichBOX/files/update.key), в репозиторий его не класть.
OUT: папка ветки richbox-app. Всё в ней зашифровано AES-256-GCM: 12 байт nonce, потом данные."""
import sys,os,json,hashlib,shutil,secrets
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
key,out,id_,date,title,notes,*fs=sys.argv[1:]
g=AESGCM(bytes.fromhex(open(key).read().strip()))
def seal(b,name): n=secrets.token_bytes(12); return n+g.encrypt(n,b,name.encode())
shutil.rmtree(out+'/f',ignore_errors=True); os.makedirs(out+'/f'); L=[]; seen={}
for x in fs:
    p,src=x.split('=',1); b=open(src,'rb').read(); h=hashlib.sha256(b).hexdigest()
    u=seen.get(h)
    if not u: u=seen[h]='f/'+h[:32]; open(out+'/'+u,'wb').write(seal(b,h))
    L.append(dict(path=p,url=u,sha=h,size=len(b)))
m=dict(id=int(id_),date=date,title=title,notes=[l.strip() for l in open(notes,encoding='utf-8') if l.strip()],files=L)
open(out+'/update.bin','wb').write(seal(json.dumps(m,ensure_ascii=False).encode(),'update'))
print(len(L),'файлов',sum(f['size'] for f in L)//1024,'КБ')
