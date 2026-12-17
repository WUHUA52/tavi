"""Build a file:// app with all dependencies embedded. Requires Python 3.9+."""
import base64, hashlib, html, json, pathlib, tarfile, urllib.request, zipfile
root = pathlib.Path(__file__).resolve().parent
assets, dist, src = (root/x for x in ('.assets','dist','src'))
assets.mkdir(exist_ok=True)
dist.mkdir(exist_ok=True)
def asset(name, url, digest):
    path=assets/name
    if not path.is_file():
        print('Fetching',name,flush=True)
        with urllib.request.urlopen(url,timeout=180) as resp:
            data=resp.read()
        if hashlib.sha256(data).hexdigest()!=digest:
            raise ValueError('Unexpected download hash for '+name)
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
        raise ValueError('Untrusted local file '+name)
    return path

runtime=asset('runtime.tgz','https://registry.npmjs.org/@fugood/node-whisper-wasm/-/node-whisper-wasm-1.2.0-rc.3.tgz',
'46d7cdb80863f72a3bb781c7c8af6dd838a6696cfe2e28e51b25f2fbf65e3f0f')
model=asset('tiny.bin','https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin',
'c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b')
lex=asset('vader.txt','https://raw.githubusercontent.com/cjhutto/vaderSentiment/master/vaderSentiment/vader_lexicon.txt',
'ec636f884f36b5de6a4d681b2f61c08c2ec90eeb440472033f3307d0d6fa8bc9')
def read(path):
    return path.read_text(encoding='utf8')
def b64(raw):
    return base64.b64encode(raw).decode('ascii')
with tarfile.open(runtime) as pkg:
    glue=pkg.extractfile('package/wasm/whisper-node.js').read()
    # A file URL has an opaque origin. Use a classic Blob worker with inline glue.
    glue=glue.replace(b'import.meta.url',b'self.location.href').replace(b'export default createWhisperNodeModule;',b'')
    wasm=pkg.extractfile('package/wasm/whisper-node.wasm').read()
lexicon={}
for row in read(lex).splitlines():
    word,score,*_=row.split('\t')
    if word.replace("'",'').isalnum():
        lexicon[word.lower()]=float(score)
lex_js='const lexicon = JSON.parse('+json.dumps(json.dumps(lexicon,separators=(',',':')))+');'
(dist/'lexicon.js').write_text(lex_js,encoding='utf8')
scripts=[lex_js]+[read(src/(name+'.js')) for name in ('acoustics','language','examples','record','app')]
page=read(src/'layout.html')
def block(ident,raw):
    return '<script type="application/octet-stream" id="'+ident+'">'+b64(raw)+'</script>'
def code(js):
    if '</script' in js.lower():
        raise ValueError('Unexpected end of script tag')
    return '<script>\n"use strict";\n'+js+'\n</script>'
legal='\n\n'.join(p.name+'\n'+read(p) for p in sorted((root/'licenses').glob('*.txt')))
css = read(src/'style.css').replace('MANROPE_WOFF2', b64((src/'manrope.woff2').read_bytes()))
page=page.replace('<!--CSS-->','<style>'+css+'</style>')
page=page.replace('<!--NOTICES-->',html.escape(legal))
page=page.replace('<!--BUNDLE-->',block('workerJS',glue+b'\n'+(src/'decode.js').read_bytes())+block('binary',wasm)+block('weights',model.read_bytes())+code('\n'.join(scripts)))
(dist/'Tavi.html').write_bytes(page.encode('utf-8'))
(dist/'Tavi-Windows.zip').unlink(missing_ok=True)  # Replaced by Tavi.zip, which also runs on macOS.
with zipfile.ZipFile(dist/'Tavi.zip','w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
    for p in [dist/'Tavi.html',root/'Start-Tavi.cmd',root/'Start-Tavi.command',root/'README.md']:
        z.write(p,p.name)  # Keeps the launcher's executable bit for macOS.
print('Built dist/Tavi.html and dist/Tavi.zip')
