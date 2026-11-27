# -*- coding: utf-8 -*-
"""Local Wi-Fi keepalive and comparative download testing; Python stdlib only."""
import collections, concurrent.futures, ctypes, ipaddress, json, os, random, re, secrets, socket, statistics, struct, subprocess, threading, time, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
DNS=['223.5.5.5','119.29.29.29','114.114.114.114','180.76.76.76','1.2.4.8','101.226.4.6']
DOMAINS=['www.baidu.com','www.qq.com','www.taobao.com','www.doubao.com']
METHODS={'off':('无保活（对照）',0),'dns3':('六组 DNS 循环 · 3 秒',3),'gateway':('网关 Ping · 1 秒',1),'public':('公网 Ping · 1 秒',1),'tcp':('TCP 连接 · 3 秒',3),'mixed':('DNS + Ping + TCP · 3 秒',3),'dns1':('六组 DNS 循环 · 1 秒',1),'dns5':('六组 DNS 循环 · 5 秒',5)}
METHODS.update({'mixed1':('DNS + Ping + TCP · 1 秒',1),'mixed5':('DNS + Ping + TCP · 5 秒',5),'tcp1':('TCP 连接 · 1 秒',1),'tcp5':('TCP 连接 · 5 秒',5),'dns10':('六组 DNS 循环 · 10 秒',10)})
CANDIDATES=['dns3','gateway','public','tcp','mixed','dns1','dns5','mixed1','mixed5','tcp1','tcp5','dns10']
HISTORY_PATH=Path(__file__).with_name('wifi_history.json')
ACTIVE_CAP=96*1048576
TOKEN=secrets.token_urlsafe(24)
URL='https://speed.cloudflare.com/__down?bytes=1048576'
WIN=os.name=='nt'
if WIN:
    from ctypes import wintypes as w
    class IFROW(ctypes.Structure):
        _fields_=[('name',w.WCHAR*256)]+[(x,w.DWORD) for x in ('idx','type','mtu','speed','physlen')]+[('phys',ctypes.c_ubyte*8)]+[(x,w.DWORD) for x in ('admin','oper','last','rx','inucast','innucast','indiscards','inerrors','inunknown','tx','outucast','outnucast','outdiscards','outerrors','outqlen','desclen')]+[('desc',ctypes.c_ubyte*256)]
    IPH=ctypes.WinDLL('iphlpapi')
    IPH.GetIfTable.argtypes=[ctypes.c_void_p,ctypes.POINTER(w.DWORD),w.BOOL]; IPH.GetIfTable.restype=w.DWORD
    IPH.GetBestInterface.argtypes=[w.DWORD,ctypes.POINTER(w.DWORD)]; IPH.GetBestInterface.restype=w.DWORD

def interfaces():
    if WIN:
        size=w.DWORD(0); IPH.GetIfTable(None,ctypes.byref(size),False)
        for _ in range(3):
            buf=ctypes.create_string_buffer(max(size.value,4)); result=IPH.GetIfTable(buf,ctypes.byref(size),False)
            if result==0: break
            if result!=122: raise OSError('读取网卡失败 '+str(result))
        else: raise OSError('读取网卡失败')
        n=w.DWORD.from_buffer(buf).value; rows=[]
        for i in range(n):
            r=IFROW.from_buffer_copy(buf,4+i*ctypes.sizeof(IFROW)); raw=bytes(r.desc[:min(r.desclen,256)]).rstrip(b'\0')
            try: name=raw.decode('utf-8')
            except UnicodeError: name=raw.decode('mbcs',errors='replace')
            rows.append({'id':str(r.idx),'name':name or r.name,'rx':int(r.rx),'tx':int(r.tx),'up':r.oper in (4,5),'wifi':r.type==71,'wrap':2**32})
        return rows
    rows=[]
    for line in Path('/proc/net/dev').read_text().splitlines()[2:]:
        name,stats=line.split(':'); name=name.strip(); v=stats.split()
        rows.append({'id':name,'name':name,'rx':int(v[0]),'tx':int(v[8]),'up':name!='lo','wifi':name.startswith('wl'),'wrap':None})
    return rows

def choose_adapter(rows):
    if WIN:
        idx=w.DWORD(); addr=int.from_bytes(socket.inet_aton('223.5.5.5'),'little')
        if IPH.GetBestInterface(addr,ctypes.byref(idx))==0 and any(r['id']==str(idx.value) for r in rows): return str(idx.value)
    else:
        try:
            for line in Path('/proc/net/route').read_text().splitlines()[1:]:
                v=line.split()
                if v[1]=='00000000': return v[0]
        except OSError: pass
    return next((r['id'] for r in rows if r['up'] and r['wifi']),next((r['id'] for r in rows if r['up']),''))

def dns(ip,domain):
    start=time.monotonic(); ident=random.randrange(65536); labels=b''.join(bytes([len(x)])+x for x in domain.encode().split(b'.'))+b'\0'; msg=struct.pack('!6H',ident,0x100,1,0,0,0)+labels+struct.pack('!HH',1,1)
    try:
        with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
            s.settimeout(1.5); s.connect((ip,53)); s.send(msg); data=s.recv(4096)
        if len(data)>=12:
            rid,flags,_,ans,_,_=struct.unpack('!6H',data[:12]);
            if rid==ident and flags&0x8000 and not flags&15 and ans: return (time.monotonic()-start)*1000
    except OSError: pass
    return None

def ping(ip):
    try:
        cmd=['ping','-n','1','-w','1000',ip] if WIN else ['ping','-c','1','-W','1',ip]
        p=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=2.5,creationflags=0x08000000 if WIN else 0)
        match=re.search(rb'[=<]\s*(\d+(?:\.\d+)?)\s*ms',p.stdout,re.I)
        return float(match.group(1)) if p.returncode==0 and match else None
    except (OSError,subprocess.TimeoutExpired): return None

def tcp(ip):
    start=time.monotonic()
    try:
        with socket.create_connection((ip,443),timeout=1.5): return (time.monotonic()-start)*1000
    except OSError: return None

class Engine:
    def __init__(self):
        self.lock=threading.RLock(); self.stop=threading.Event(); self.retest=threading.Event(); self.thread=None; self.active='off'; self.cfg={}; self.running=False; self.phase='未启动'; self.winner=None; self.result=[]; self.log=collections.deque(maxlen=100); self.stats={}; self.speed=None; self.up_speed=None; self.adapter=''; self.net='未知'; self.fail=0; self.budget=0; self.tested=0; self.total=0; self.last_rx=None; self.traffic=collections.deque(maxlen=90); self.next_test=0; self.test_now=False; self.history=collections.deque(maxlen=120); self.samples=collections.deque(maxlen=600); self.traffic=collections.deque(maxlen=300); self.reference=None; self.dynamic_reason="等待有效样本"; self.profile=""; self.bench_kind=""; self.last_cycle=0; self.history_error=""; self.load_history()
    def load_history(self):
        try:
            raw=json.loads(HISTORY_PATH.read_text(encoding='utf-8'))
            if isinstance(raw,list):
                for h in raw[-120:]:
                    if isinstance(h,dict) and h.get('winner') in METHODS and isinstance(h.get('rows'),list) and isinstance(h.get('pairs'),dict): self.history.append(h)
        except FileNotFoundError: pass
        except Exception: self.history_error='历史文件无法读取；本次仍可运行。'
    def save_history(self):
        try:
            tmp=HISTORY_PATH.with_suffix('.tmp'); tmp.write_text(json.dumps(list(self.history),ensure_ascii=False),encoding='utf-8'); tmp.replace(HISTORY_PATH)
        except OSError as e: self.history_error='历史保存失败：'+str(e)
    def rankings(self):
        with self.lock: records=list(self.history)
        out=[]
        for m in CANDIDATES:
            vals=[r for h in records[-60:] if h.get('profile')==self.profile for r in h['rows'] if r.get('id')==m and r.get('valid')==2 and r.get('gain') is not None and r.get('speed') is not None]
            if vals:
                out.append(dict(id=m,name=METHODS[m][0],n=len(vals),wins=sum(bool(r.get('eligible')) for r in vals),gain=round(statistics.median(r['gain'] for r in vals),1),speed=round(statistics.median(r['speed'] for r in vals),1)))
        return sorted(out,key=lambda r:(r['wins']/r['n'],r['gain'],r['speed']),reverse=True)
    def recent(self,seconds=30,method=None):
        now=time.time()
        with self.lock: return [r['rx'] for r in self.samples if now-r['time']<=seconds and (method is None or r['method']==method) and not r['phase'].startswith('对照测试')]
    def loaded(self):
        v=self.recent(15)
        return len(v)>=8 and statistics.median(v)>=20 and sum(x>=10 for x in v)>=len(v)*.75
    def note(self,s):
        with self.lock: self.log.appendleft({'time':time.strftime('%H:%M:%S'),'text':s})
    def set(self,**kwargs):
        with self.lock:
            for k,v in kwargs.items(): setattr(self,k,v)
    def start(self,cfg):
        with self.lock:
            if self.running: raise ValueError('请先停止当前运行')
            self.cfg=cfg; self.stop=threading.Event(); self.retest=threading.Event(); self.running=True; self.result=[]; self.log.clear(); self.stats={}; self.winner=None; self.active='off'; self.budget=0; self.tested=0; self.total=0; self.net='未知'; self.fail=0; self.speed=None; self.up_speed=None; self.traffic.clear(); self.samples.clear(); self.phase='正在初始化'; self.next_test=0; self.adapter=cfg['adapter']; self.last_rx=None; self.reference=None; self.dynamic_reason='初始化'; self.bench_kind=''; self.last_cycle=0; self.profile=json.dumps([cfg['adapter'],cfg['gateway'],cfg['public'],cfg['source'],cfg['url'] if cfg['source']=='active' else '',cfg['window']],ensure_ascii=False)
            self.thread=threading.Thread(target=self.run,daemon=True); self.thread.start()
    def probe_round(self,method,ex,seq):
        c=self.cfg; calls=[]
        if method.startswith(('dns','mixed')): calls.extend((f'DNS {ip}',dns,(ip,DOMAINS[seq%len(DOMAINS)])) for ip in DNS)
        if method=='gateway' or method.startswith('mixed'): calls.append(('网关 Ping',ping,(c['gateway'],)))
        if method=='public' or method.startswith('mixed'): calls.append(('公网 Ping',ping,(c['public'],)))
        if method.startswith(('tcp','mixed')): calls.append(('TCP 443',tcp,(c['public'],)))
        if method=='health': calls=[('联网检测 DNS',dns,(DNS[0],DOMAINS[0])),('联网检测 TCP',tcp,(c['public'],))]
        futures={ex.submit(f,*args):name for name,f,args in calls}; external=[]
        for f in concurrent.futures.as_completed(futures):
            name=futures[f]
            try: value=f.result()
            except Exception: value=None
            if name!='网关 Ping': external.append(value is not None)
            with self.lock:
                r=self.stats.setdefault(name,{'name':name,'n':0,'ok':0,'last':None,'avg':None,'samples':collections.deque(maxlen=60)})
                r['n']+=1; r['last']=None if value is None else round(value,1)
                if value is not None: r['ok']+=1; r['samples'].append(value); r['avg']=round(statistics.mean(r['samples']),1)
        if external:
            self.fail=0 if any(external) else self.fail+1
            state='可达' if any(external) else ('疑似断网 / 外部探测均失败' if self.fail>=2 else '外部探测失败')
            if state=='可达' and self.net.startswith('疑似'): self.note('外部网络探测恢复成功')
            if state.startswith('疑似') and not self.net.startswith('疑似'): self.note('外部网络连续探测失败；保持低频重试，不修改系统配置')
            self.set(net=state)
    def probe_loop(self):
        seq=0; prev=None; due=0; health_due=0
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
            while not self.stop.is_set():
                with self.lock: method=self.active; phase=self.phase
                now=time.monotonic()
                if method!=prev: due=now; prev=method
                if method!='off' and now>=due:
                    self.probe_round(method,ex,seq); seq+=1; due=now+METHODS[method][1]
                    if self.net.startswith('疑似') and not phase.startswith('对照测试'): due=max(due,time.monotonic()+5)
                    if method not in ('gateway',): health_due=now+30
                elif not phase.startswith('对照测试') and now>=health_due:
                    self.probe_round('health',ex,seq); health_due=now+30
                self.stop.wait(.15)
    def counter(self):
        rows=interfaces(); aid=self.adapter
        if aid=='auto':
            aid=choose_adapter(rows)
            if aid: self.adapter=aid
        r=next((r for r in rows if r['id']==aid),None)
        if r is None: raise OSError('所选网卡不可用')
        return r,time.monotonic()
    @staticmethod
    def rate(a,b,key):
        ra,ta=a; rb,tb=b
        if ra['id']!=rb['id'] or tb<=ta: return None
        d=rb[key]-ra[key]
        if d<0 and rb['wrap']: d+=rb['wrap']
        if d<0: return None
        val=d/(tb-ta)/1024
        return val if val<2_000_000 else None
    def speed_loop(self):
        prev=None
        while not self.stop.is_set():
            try:
                curr=self.counter(); val=self.rate(prev,curr,'rx') if prev else None; up=self.rate(prev,curr,'tx') if prev else None; prev=curr
                with self.lock:
                    self.speed=None if val is None else round(val,1); self.up_speed=None if up is None else round(up,1); self.last_rx=curr[0]['name']
                    if val is not None:
                        self.traffic.append(round(val,1)); self.samples.append({"time":time.time(),"rx":round(val,1),"tx":round(up,1) if up is not None else None,"method":self.active,"phase":self.phase})
            except Exception: prev=None; self.set(speed=None,up_speed=None)
            self.stop.wait(1)
    def active_sample(self):
        # Read at most 1 MiB; no proxy setting changes. Never treat errors as zero speed.
        cap=min(1048576, max(0,ACTIVE_CAP-self.budget)); count=0; t0=None; start=time.monotonic()
        if cap<32768: return None
        try:
            url=self.cfg['url']; req=urllib.request.Request(url,headers={'Range':'bytes=0-1048575','Cache-Control':'no-cache','Accept-Encoding':'identity','User-Agent':'LocalWiFiTest/1.0'})
            with urllib.request.urlopen(req,timeout=4) as r:
                t0=time.monotonic()
                while count<cap and not self.stop.is_set() and time.monotonic()-start<self.cfg['window']:
                    data=r.read1(min(16384,cap-count)) if hasattr(r,'read1') else r.read(min(16384,cap-count))
                    if not data: break
                    count+=len(data)
            elapsed=time.monotonic()-t0
            return count/1024/max(elapsed,.001) if count>=32768 and not self.stop.is_set() else None
        except (OSError,ValueError,TimeoutError): return None
        finally:
            with self.lock: self.budget+=count
    def sample(self,method):
        self.set(active=method,phase='对照测试 · '+METHODS[method][0]); self.note('开始比较：'+METHODS[method][0])
        if self.stop.wait(4): return None
        value=None
        if self.cfg['source']=='active': value=self.active_sample()
        else:
            try:
                prev=self.counter(); vals=[]; end=time.monotonic()+self.cfg['window']
                while time.monotonic()<end and not self.stop.is_set():
                    if self.stop.wait(min(1,max(0,end-time.monotonic()))): return None
                    curr=self.counter(); v=self.rate(prev,curr,'rx'); prev=curr
                    if v is not None: vals.append(v)
                # Idle/paused traffic is inconclusive, not evidence of a speed gain.
                if len(vals)>=max(5,self.cfg['window']*.65) and sum(v>=5 for v in vals)>=len(vals)*.75 and statistics.median(vals)>=10:
                    value=statistics.mean(vals)
            except OSError: pass
        with self.lock: self.tested+=1
        self.note(METHODS[method][0]+'：'+('样本无效 / 下载可能暂停' if value is None else f'{value:.1f} KiB/s'))
        return value
    def publish(self,pairs):
        rows=[]; minimum=32 if self.cfg['source']=='active' else 20
        for m,ps in pairs.items():
            valid=[(b,v) for b,v in ps if b is not None and v is not None and max(b,v)>=minimum]
            base=statistics.mean(b for b,v in valid) if valid else None; speed=statistics.mean(v for b,v in valid) if valid else None
            gains=[(v-b)/max(b,5)*100 for b,v in valid]; good=len(valid)==2 and all(v-b>=10 and g>=15 for (b,v),g in zip(valid,gains))
            rows.append({'id':m,'name':METHODS[m][0],'valid':len(valid),'pairs':len(ps),'base':round(base,1) if base is not None else None,'speed':round(speed,1) if speed is not None else None,'gain':round((speed-base)/base*100,1) if base is not None and base>0 else None,'paired_gain':round(statistics.median(gains),1) if gains else None,'eligible':good})
        self.set(result=rows); return rows
    def benchmark(self,full=False):
        previous=self.winner if self.winner is not None else 'dns3'
        ranks=self.rankings()
        if full:
            # Full benchmark includes all supported candidates.
            candidates=CANDIDATES.copy()
        else:
            candidates=list(dict.fromkeys([previous]+[r['id'] for r in ranks[:2]]+['mixed','tcp','dns3']))
            candidates=[m for m in candidates if m!='off'][:4]
            if previous.startswith('mixed'): candidates=list(dict.fromkeys([previous,'mixed1','mixed5']+candidates))[:5]
            elif previous.startswith('tcp'): candidates=list(dict.fromkeys([previous,'tcp1','tcp5']+candidates))[:5]
            elif previous.startswith('dns'): candidates=list(dict.fromkeys([previous,'dns1','dns5','dns10']+candidates))[:5]
        if self.cfg['source']=='active' and ACTIVE_CAP-self.budget<len(candidates)*4*1048576:
            self.set(dynamic_reason='主动测速预算不足，保留当前方案'); self.note('主动测速本次运行上限 96 MiB，停止自动下载测试。'); return previous
        self.set(result=[],tested=0,total=len(candidates)*4,phase='对照测试 · 准备',next_test=0,bench_kind='全面比较' if full else '快速复测')
        pairs={m:[] for m in candidates}; invalid_streak=0; order=candidates.copy(); random.shuffle(order)
        for round_no in range(2):
            sequence=order if round_no==0 else list(reversed(order))
            for i,m in enumerate(sequence):
                if self.stop.is_set(): return previous
                seq=['off',m] if (order.index(m)+round_no)%2==0 else [m,'off']; vals={k:self.sample(k) for k in seq}
                b,v=vals['off'],vals[m]; pairs[m].append((b,v)); self.publish(pairs)
                invalid_streak=invalid_streak+1 if b is None or v is None else 0
                if invalid_streak>=2:
                    self.note('连续两组无效，暂停比较并恢复原方案；请检查下载是否持续。'); self.set(dynamic_reason='样本不足，保留原方案'); return previous
        if self.stop.is_set(): return previous
        rows=self.publish(pairs); eligible=[r for r in rows if r['eligible']]; valid=[r for r in rows if r['valid']==2]
        old=next((r for r in eligible if r['id']==previous),None)
        if eligible:
            # Paired relative gains establish benefit, absolute speed decides winner.
            best=max(eligible,key=lambda x:(x['speed'],x['gain'] or 0)); choice=best['id']
            if old and best['speed']<old['speed']*1.10: choice=previous
            self.note('选择 '+METHODS[choice][0]+'；合格方案中优先实际速度，10%切换缓冲。')
        elif len(valid)==len(candidates): choice='off'; self.note('本轮未发现稳定提升；采用无保活。')
        else: choice=previous; self.note('样本不完整，保留原方案。')
        with self.lock:
            self.history.append({'time':time.time(),'source':self.cfg['source'],'window':self.cfg['window'],'profile':self.profile,'kind':self.bench_kind,'winner':choice,'rows':rows,'pairs':{m:[{'base':b,'speed':v} for b,v in ps] for m,ps in pairs.items()}}); self.save_history()
        return choice
    def run(self):
        p=threading.Thread(target=self.probe_loop,daemon=True); s=threading.Thread(target=self.speed_loop,daemon=True); p.start(); s.start()
        try:
            c=self.cfg
            if c['mode']!='auto': self.set(active=c['mode'],phase='手动持续保活',winner=c['mode'],dynamic_reason='手动锁定'); self.stop.wait(); return
            try:
                r,_=self.counter(); self.profile=json.dumps([r['id'],c['gateway'],c['public'],c['source'],c['url'] if c['source']=='active' else '',c['window']],ensure_ascii=False)
            except OSError: pass
            rank=self.rankings(); prior=next((r['id'] for r in rank if r['wins']>0),'dns3')
            self.set(active=prior,winner=prior,phase='等待有效下载',dynamic_reason='初始保活；等待验证'); self.note('初始采用 '+METHODS[prior][0]+'，历史仅作候选参考。')
            full=True; cycle=0
            while not self.stop.is_set():
                if c['source']=='passive':
                    self.set(phase='等待有效下载')
                    while not self.stop.is_set() and not self.loaded(): self.stop.wait(1)
                if self.stop.is_set(): break
                self.retest.clear(); choice=self.benchmark(full=full)
                if self.stop.is_set(): break
                cycle+=1; row=next((r for r in self.result if r['id']==choice and r['eligible']),None); ref=row['speed'] if row and c['source']=='passive' else None; self.set(winner=choice,active=choice,phase='持续采用当前方案',reference=ref,next_test=time.time()+c['minutes']*60 if c['minutes'] else 0,last_cycle=time.time()); self.note('开始持续监控。')
                low_since=None; recovery=False; was_bad=False; full=False
                while not self.stop.is_set():
                    now=time.time(); elapsed=now-self.last_cycle
                    manual=self.retest.is_set(); scheduled=bool(self.next_test and now>=self.next_test)
                    if self.net.startswith('疑似'): was_bad=True
                    elif was_bad and self.net=='可达': recovery=True; was_bad=False
                    v30=self.recent(30,choice); v120=self.recent(120,choice)
                    loaded=self.loaded() if c['source']=='passive' else False
                    if loaded and len(v30)>=20:
                        short=statistics.median(v30)
                        if elapsed>=30 and self.reference is None: self.reference=short
                        if self.reference is not None and short>=self.reference*.8 and len(v120)>=60: self.reference=max(self.reference*.98,statistics.median(v120))
                        falling=self.reference is not None and short<self.reference*.60
                        low_since=(low_since or now) if falling else None
                    else: low_since=None
                    dynamic=bool(low_since and now-low_since>=30 and elapsed>=180 and c.get('dynamic',True))
                    if c['source']=='active' and ACTIVE_CAP-self.budget<20*1048576:
                        self.set(dynamic_reason='主动流量预算接近上限；仅保活')
                        if manual: self.retest.clear(); self.note('预算不足；重新启动可重置预算。')
                        self.stop.wait(1); continue
                    if manual or scheduled or dynamic or (recovery and elapsed>=180):
                        if c['source']=='passive' and not loaded:
                            self.set(dynamic_reason='等待下载恢复；暂不复测')
                        else:
                            why='手动复测' if manual else '定时复测' if scheduled else '下载速度持续下降' if dynamic else '网络恢复后复测'
                            self.set(dynamic_reason=why); self.note('触发 '+why); full=manual or (scheduled and cycle%3==0); break
                    else:
                        self.set(dynamic_reason='等待有效下载' if c['source']=='passive' and not loaded else '持续监控 · 复测冷却中' if elapsed<180 else '持续监控 · 无需切换')
                    self.stop.wait(1)
        except Exception as e: self.note('运行异常：'+str(e))
        finally:
            self.stop.set(); p.join(timeout=4); s.join(timeout=2); self.set(active='off',running=False,phase='已停止',next_test=0)
    def diagnostic(self):
        recent=list(self.samples)[-60:]
        if len(recent)<30: return {'label':'样本不足','message':'需要至少 30 秒网卡统计；持续下载同一大文件更有参考价值。','n':len(recent),'median':None,'spread':None}
        methods={r['method'] for r in recent}
        if len(methods)!=1 or any(r['phase'].startswith('对照测试') for r in recent): return {'label':'方案切换中','message':'等待同一方案稳定运行，再观察速度平台。','n':len(recent),'median':None,'spread':None}
        vals=sorted(r['rx'] for r in recent); median=statistics.median(vals); lo=vals[int((len(vals)-1)*.1)]; hi=vals[int((len(vals)-1)*.9)]; spread=(hi-lo)/max(median,1)*100
        if median<20 or lo<5: label='负载不足或间歇传输'; msg='请保持同一大文件持续下载；空闲、下载完成和应用停顿都会影响判断。'
        elif spread<=20: label='观察到稳定速度平台'; msg='可能涉及套餐限速、基站调度、设备性能或下载源限制。仅凭本地吞吐量无法判定商家限速。'
        else: label='速度波动明显'; msg='可能涉及信号、拥塞、下载源或其他业务流量；建议在不同时段重复比较。'
        return {'label':label,'message':msg,'n':len(vals),'median':round(median,1),'spread':round(spread,1),'p10':round(lo,1),'p90':round(hi,1)}
    def _median_recent(self,seconds):
        vals=self.recent(seconds,self.active); return round(statistics.median(vals),1) if vals else None
    def snapshot(self):
        with self.lock:
            return {'running':self.running,'phase':self.phase,'active':self.active,'winner':self.winner,'speed':self.speed,'up':self.up_speed,'adapter':self.last_rx,'net':self.net,'budget':self.budget,'tested':self.tested,'total':self.total,'result':self.result,'log':list(self.log),'stats':[{k:v for k,v in r.items() if k!='samples'} for r in self.stats.values()],'traffic':list(self.traffic),'next_test':self.next_test,'cfg':self.cfg,'stopping':self.stop.is_set() and self.running,'diagnostic':self.diagnostic(),'history':list(self.history)[-30:],'rankings':self.rankings(),'reference':self.reference,'short':self._median_recent(30),'long':self._median_recent(120),'dynamic_reason':self.dynamic_reason,'bench_kind':self.bench_kind,'history_error':self.history_error}

E=Engine()
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self,obj,status=200,html=False):
        data=(obj if html else json.dumps(obj,ensure_ascii=False)).encode(); self.send_response(status); self.send_header('Content-Type','text/html; charset=utf-8' if html else 'application/json; charset=utf-8'); self.send_header('Content-Length',str(len(data))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.end_headers(); self.wfile.write(data)
    def valid_host(self): return self.headers.get('Host')==f'127.0.0.1:{self.server.server_port}'
    def do_GET(self):
        if not self.valid_host(): return self.send({'error':'非法主机'},403)
        if self.path=='/': return self.send(Path(__file__).with_name('index.html').read_text(encoding='utf-8').replace('__TOKEN__',TOKEN).replace('__METHODS__',json.dumps(METHODS,ensure_ascii=False)).replace('__URL__',URL),html=True)
        if self.path=='/state': return self.send(E.snapshot())
        if self.path=='/adapters':
            try:
                rows=interfaces(); return self.send({'rows':rows,'default':choose_adapter(rows)})
            except Exception as e: return self.send({'error':str(e)},400)
        return self.send({'error':'未找到'},404)
    def do_POST(self):
        if not self.valid_host() or self.headers.get('X-Local-Token')!=TOKEN or self.headers.get('Origin') not in (None,'http://'+self.headers.get('Host','')): return self.send({'error':'拒绝请求'},403)
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=8192: raise ValueError('请求长度错误')
            a=json.loads(self.rfile.read(n))
            if self.path=='/stop': E.stop.set(); return self.send({'ok':True})
            if self.path=='/retest':
                if not E.running or E.cfg.get('mode')!='auto': raise ValueError('仅自动模式可重新比较')
                if E.phase.startswith('对照测试'): raise ValueError('正在比较，请等待当前比较结束')
                E.retest.set(); return self.send({'ok':True})
            if self.path!='/start': return self.send({'error':'未找到'},404)
            mode=a['mode']; source=a['source']; window=int(a['window']); minutes=int(a['minutes']); adapter=a['adapter']; gateway=str(ipaddress.IPv4Address(a['gateway'])); public=str(ipaddress.IPv4Address(a['public'])); url=a['url'].strip()
            if mode not in ['auto',*METHODS] or source not in ['passive','active'] or not 8<=window<=60 or minutes not in (0,15,30,60,120): raise ValueError('设置无效')
            if adapter!='auto' and adapter not in [r['id'] for r in interfaces()]: raise ValueError('网卡不存在')
            parsed=urllib.parse.urlsplit(url)
            if source=='active' and (parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username or parsed.password): raise ValueError('请输入有效的 HTTP/HTTPS 下载地址')
            E.start(dict(mode=mode,source=source,window=window,minutes=minutes,adapter=adapter,gateway=gateway,public=public,url=url,dynamic=str(a.get('dynamic','1'))=='1')); return self.send({'ok':True})
        except (ValueError,KeyError,TypeError,OSError) as e: return self.send({'error':str(e)},400)

def main():
    server=ThreadingHTTPServer(('127.0.0.1',0),Handler); url=f'http://127.0.0.1:{server.server_port}/'; print('随身 WiFi 智能保活 V4：'+url+'\n请保持此窗口运行。Ctrl+C 退出。',flush=True)
    threading.Timer(.5,lambda:webbrowser.open(url)).start()
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: E.stop.set(); server.server_close()
if __name__=='__main__': main()
