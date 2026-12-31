#!/usr/bin/env python3
"""Sweep every published TPCR HTML page at 390 and 1280 px.

Discovery starts from the build output, not from a list of canonical pages.
Every .html, extensionless and index URL, static redirect source, and internal
link on those pages is requested; only identical final destinations are merged.

Usage: python3 scripts/sweep-tpcr.py BUILD_DIR BASE_URL --output result.json
Requires Playwright and Chrome.
"""
import argparse, json, re, sys, tempfile, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit, urljoin, unquote

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def variants(f):
    p = "/" + urllib.parse.quote(f)
    out = {p}
    if f.endswith("/index.html") or f == "index.html":
        d = p[:-len("index.html")]
        out.add(d)
        if d != "/":
            out.add(d.rstrip("/"))
    elif f.endswith(".html"):
        out.add(p[:-5])
    return out

def discover(build):
    files = set()
    for p in build.rglob("*.html"):
        f = p.relative_to(build).as_posix()
        s = p.read_text(errors="replace")
        title = re.search(r"<title[^>]*>(.*?)</title>", s, re.S | re.I)
        title = title.group(1) if title else ""
        related = (
            f.startswith(("theme-park-crowd-report/", "updates/tpcr/"))
            or "/theme-park-crowd-report/tpcr-daylight.css" in s
            or (f.startswith("blog/") and re.search(r"Theme Park Crowd Report|\bTPCR\b", title, re.I))
            or (f != "index.html" and "/" not in f and (build / "theme-park-crowd-report" / f).exists())
        )
        if related:
            files.add(f)
    routes = set()
    links = set()
    for f in files:
        routes.update(variants(f))
        s = (build / f).read_text(errors="replace")
        base = "https://local.invalid/" + urllib.parse.quote(f)
        for href in re.findall(r'<a\b[^>]*\bhref=["\']([^"\']+)["\']', s, re.I):
            u = urlsplit(urljoin(base, href.replace("&amp;", "&")))
            if u.netloc in ("local.invalid", "hazeydata.ai", "www.hazeydata.ai"):
                path = u.path
                if path.startswith(("/theme-park-crowd-report", "/updates/tpcr", "/blog/")):
                    target = unquote(path).lstrip("/")
                    candidate = build / target
                    if path.endswith("/"):
                        candidate = build / (target + "index.html")
                    elif not Path(target).suffix:
                        candidate = build / (target + ".html")
                        if not candidate.exists() and (build / target / "index.html").exists():
                            candidate = build / target / "index.html"
                    if candidate.is_file() and candidate.relative_to(build).as_posix() in files:
                        links.add(path)
    routes.update(links)
    redirects = build / "_redirects"
    if redirects.exists():
        for line in redirects.read_text().splitlines():
            cols = line.split()
            if len(cols) < 2 or cols[0].startswith("#"):
                continue
            src, dst = cols[0], cols[1]
            if "*" in src or ":" in src:
                continue
            if dst.startswith(("/", "https://hazeydata.ai/")):
                dest = urlsplit(dst).path
                srcp = src
            else:
                continue
            if (srcp in routes or dest in routes) and srcp not in ("/", "/index.html") and "canada" not in srcp:
                routes.add(srcp)
    return sorted(files), sorted(routes)

JS = r"""
() => {
 const parse = s => {
   const m = s.match(/rgba?\(([^)]+)\)/);
   if (!m) return [0,0,0,0];
   const a = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
   return [a[0],a[1],a[2],a.length>3?a[3]:1];
 };
 const blend = (f,b) => [0,1,2].map(i => f[i]*f[3]+b[i]*(1-f[3])).concat([1]);
 const lum = c => {
   const a=c.slice(0,3).map(v=>{v/=255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)});
   return .2126*a[0]+.7152*a[1]+.0722*a[2];
 };
 const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 const bg = el => {
   const chain=[]; for(let e=el;e;e=e.parentElement) chain.unshift(e);
   let c=[255,255,255,1];
   for(const e of chain)c=blend(parse(getComputedStyle(e).backgroundColor),c);
   return c;
 };
 const visible=el=>{
   if(!el.getClientRects().length)return false;
   for(let e=el;e;e=e.parentElement){
     const s=getComputedStyle(e);
     if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false;
   }
   return true;
 };
 const measure=el=>{
   const s=getComputedStyle(el), b=bg(el), fg=parse(s.color);
   let opacity=1;for(let e=el;e;e=e.parentElement)opacity*=Number(getComputedStyle(e).opacity);
   let effectiveBg=b;
   let parent=el.parentElement;
   // Approximate group opacity against the nearest opaque parent background.
   if(opacity<1 && parent) {
     const outer=bg(parent);
     effectiveBg=blend([b[0],b[1],b[2],opacity],outer);
     fg[3]*=opacity;
     const f=blend([fg[0],fg[1],fg[2],opacity],outer);
     return ratio(f,effectiveBg);
   }
   return ratio(blend(fg,b),b);
 };
 const contrast=[];let checked=0;
 for(const el of document.body.querySelectorAll('*')){
   if(['SCRIPT','STYLE','NOSCRIPT','SVG','PATH'].includes(el.tagName))continue;
   const own=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
   if(!own||!visible(el)||el.closest('.tp-paid-blur-content'))continue;
   const s=getComputedStyle(el), size=parseFloat(s.fontSize), weight=parseInt(s.fontWeight)||400;
   const large=size>=24||(size>=18.66&&weight>=700);
   const r=measure(el); checked++;
   if(r < (large?3:4.5)-0.005){
     contrast.push({tag:el.tagName.toLowerCase(),cls:String(el.className).slice(0,80),
       text:el.textContent.trim().slice(0,80),ratio:Math.round(r*100)/100,color:s.color});
   }
 }
 const unavailable=[...document.querySelectorAll('.mc.none')].map(el=>{
   const s=getComputedStyle(el),b=bg(el.parentElement);
   return {text:Math.round(measure(el)*100)/100,
     border:Math.round(ratio(blend(parse(s.borderTopColor),bg(el)),b)*100)/100,
     borderStyle:s.borderTopStyle};
 });
 const test=document.getElementById('test-checkout-wrap');
 return {
   scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth,
   daylight:[...document.querySelectorAll('link[rel=stylesheet]')].some(l=>(l.getAttribute('href')||'').includes('/theme-park-crowd-report/tpcr-daylight.css')),
   footer:[...document.querySelectorAll('footer a[href="/theme-park-crowd-report/api"]')].some(a=>a.textContent.trim()==='API Access'),
   checked,contrast,
   unavailable:unavailable.length?{count:unavailable.length,minText:Math.min(...unavailable.map(x=>x.text)),minBorder:Math.min(...unavailable.map(x=>x.border)),style:unavailable[0].borderStyle}:null,
   testCheckout:!!test && visible(test)
 };
}
"""

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("build",type=Path)
    ap.add_argument("base")
    ap.add_argument("--output",type=Path,required=True)
    ap.add_argument("--extra-inventory",type=Path,help="Optional Markdown inventory whose /routes are also checked")
    ap.add_argument("--screenshots",type=Path)
    ap.add_argument("--discover-only",action="store_true")
    args=ap.parse_args()
    base=args.base.rstrip("/")
    files,routes=discover(args.build)
    if args.extra_inventory:
        extra=set()
        for line in args.extra_inventory.read_text().splitlines():
            c=[x.strip() for x in line.split("|")]
            if len(c)>=5 and c[1].isdigit():
                extra.add(c[2].strip(chr(96)))
        routes=sorted(set(routes)|extra)
    if args.discover_only:
        print(json.dumps({"files":files,"routes":routes},indent=2))
        return 0

    opener=urllib.request.build_opener(NoRedirect)
    def check(route):
        url=base+route
        chain=[]
        try:
            for _ in range(12):
                req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0 TPCR-Sweep"})
                try:
                    resp=opener.open(req,timeout=30)
                except urllib.error.HTTPError as e:
                    resp=e
                status=resp.status if hasattr(resp,"status") else resp.code
                loc=resp.headers.get("Location")
                ctype=resp.headers.get("Content-Type","")
                resp.close()
                chain.append({"path":urlsplit(url).path,"status":status,"location":loc})
                if status in (301,302,303,307,308) and loc:
                    nxt=urljoin(url,loc)
                    if urlsplit(nxt).netloc!=urlsplit(base).netloc:
                        return {"route":route,"chain":chain,"final":nxt,"status":status,"type":"external"}
                    url=nxt
                    continue
                return {"route":route,"chain":chain,"final":urlsplit(url).path or "/","status":status,"type":ctype}
            return {"route":route,"chain":chain,"final":url,"status":-1,"type":"redirect loop"}
        except Exception as e:
            return {"route":route,"chain":chain,"final":url,"status":-1,"type":str(e)}

    with ThreadPoolExecutor(max_workers=12) as ex:
        results=list(ex.map(check,routes))
    pages=sorted({r["final"] for r in results if r["status"]==200 and "text/html" in r["type"]})
    failures=[]
    for r in results:
        if r["status"]!=200:
            failures.append({"route":r["route"],"problem":"route","detail":r})
    renders=[]
    from playwright.sync_api import sync_playwright
    if args.screenshots:
        args.screenshots.mkdir(parents=True,exist_ok=True)
    shot={
      "/theme-park-crowd-report/year-view":"year-view",
      "/blog/new-metric":"legacy-blog-new-metric",
      "/blog/archive/orlando-this-week-march-18-2026":"legacy-blog-archive",
      "/theme-park-crowd-report/trip-planner/":"trip-planner",
      "/theme-park-crowd-report/blog/":"blog-index",
    }
    with tempfile.TemporaryDirectory(prefix="tpcr-sweep-"):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,executable_path="/usr/bin/google-chrome")
            try:
              for width,height in [(390,844),(1280,900)]:
                ctx=browser.new_context(viewport={"width":width,"height":height})
                page=ctx.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                # Keep analytics and third-party embeds out of the sweep.
                page.route("**/*",lambda route: route.continue_() if urlsplit(route.request.url).netloc==urlsplit(base).netloc else route.abort())
                for path in pages:
                    errors.clear()
                    try:
                        if path.rstrip("/")=="/theme-park-crowd-report/discord":
                            # Render the Discord landing page itself without leaving the site.
                            req=urllib.request.Request(base+path,headers={"User-Agent":"Mozilla/5.0 TPCR-Sweep"})
                            body=urllib.request.urlopen(req,timeout=30).read().decode()
                            body=re.sub(r'<meta[^>]+http-equiv=["\']refresh["\'][^>]*>',"",body,flags=re.I)
                            body=re.sub(r'<script>\s*window\.location\.replace\(["\']https://discord\.gg/[^<]*<\/script>',"",body)
                            handler=lambda route,request,body=body:route.fulfill(status=200,content_type="text/html",body=body)
                            page.route(base+path,handler)
                            resp=page.goto(base+path,wait_until="domcontentloaded",timeout=30000)
                            page.unroute(base+path,handler)
                        else:
                            resp=page.goto(base+path,wait_until="domcontentloaded",timeout=30000)
                        if "year-view" in path or "trip-planner" in path:
                            page.wait_for_load_state("networkidle",timeout=15000)
                        page.wait_for_timeout(30)
                        d=page.evaluate(JS)
                        rec={"path":path,"width":width,"status":resp.status if resp else None,**d,"errors":list(errors)}
                        renders.append(rec)
                        problems=[]
                        if rec["status"]!=200:problems.append("status")
                        if d["scrollWidth"]>d["innerWidth"]:problems.append("overflow")
                        if not d["daylight"]:problems.append("not daylight")
                        # The standalone Discord redirect landing page has no site header or footer.
                        if not d["footer"] and path.rstrip("/")!="/theme-park-crowd-report/discord":problems.append("footer")
                        if d["contrast"]:problems.append("contrast")
                        if d["errors"] if "errors" in d else rec["errors"]:problems.append("javascript")
                        if d["unavailable"] and (d["unavailable"]["minText"]<4.5 or d["unavailable"]["minBorder"]<3):problems.append("unavailable days")
                        if problems:
                            failures.append({"path":path,"width":width,"problem":problems})
                        if args.screenshots and path in shot:
                            page.screenshot(path=str(args.screenshots/f"{shot[path]}-{width}.png"),full_page=False)
                    except Exception as e:
                        failures.append({"path":path,"width":width,"problem":"browser","detail":str(e)[:500]})
                ctx.close()
            finally:
                browser.close()
    summary={"files":len(files),"routes":len(routes),"routes_ok":sum(r["status"]==200 for r in results),
             "pages":len(pages),"renders":len(renders),"failures":len(failures)}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps({"summary":summary,"files":files,"routes":results,"renders":renders,"failures":failures},indent=2,ensure_ascii=False)+"\n")
    print(json.dumps(summary))
    for f in failures[:40]:
        print(json.dumps(f,ensure_ascii=False)[:500])
    return 1 if failures else 0

if __name__=="__main__":
    sys.exit(main())
