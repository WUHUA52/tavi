"""Build a file:// app with all dependencies embedded. Requires Python 3.9+."""
import array, base64, hashlib, html, json, pathlib, struct, sys, tarfile, urllib.request, zipfile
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
minilm='https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/1110a243fdf4706b3f48f1d95db1a4f5529b4d41/'
encoder_weights=asset('minilm.safetensors',minilm+'model.safetensors',
'53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db')
encoder_vocab=asset('minilm-vocab.txt',minilm+'vocab.txt',
'07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3')

def convert_encoder(weights, vocab, max_tokens=256):
    """Pack all-MiniLM-L6-v2 for src/encoder.js: int8 matrices with one float32 scale per row."""
    raw=weights.read_bytes()
    size=struct.unpack('<Q',raw[:8])[0]
    meta=json.loads(raw[8:8+size])
    parts,tensors,offset=[],{},0
    def push(data):
        nonlocal offset
        at=offset
        parts.append(data)
        offset+=len(data)
        pad=-offset%4
        parts.append(b'\0'*pad)
        offset+=pad
        return at
    for name in sorted(meta):
        if name=='__metadata__' or name.startswith('pooler.') or name.endswith('position_ids'):
            continue
        info=meta[name]
        if info['dtype']!='F32':
            raise ValueError('Unexpected tensor type for '+name)
        start,end=info['data_offsets']
        values=array.array('f',raw[8+size+start:8+size+end])
        if sys.byteorder!='little':
            values.byteswap()
        shape=list(info['shape'])
        if name=='embeddings.position_embeddings.weight':
            shape[0]=max_tokens
            values=values[:max_tokens*shape[1]]
        if len(shape)==2 and name!='embeddings.token_type_embeddings.weight':
            rows,cols=shape
            q=bytearray(rows*cols)
            scales=array.array('f',bytes(4*rows))
            for r in range(rows):
                row=values[r*cols:(r+1)*cols]
                s=max(max(row),-min(row))/127 or 1.0
                scales[r]=s
                q[r*cols:(r+1)*cols]=bytes(min(127,max(-127,int(round(v/s))))&255 for v in row)
            if sys.byteorder!='little':
                scales.byteswap()
            tensors[name]={'dtype':'i8','shape':shape,'offset':push(bytes(q)),'scales':push(scales.tobytes())}
        else:
            if sys.byteorder!='little':
                values.byteswap()
            tensors[name]={'dtype':'f32','shape':shape,'offset':push(values.tobytes())}
    words=vocab.read_text(encoding='utf8').rstrip('\n')
    if len(words.split('\n'))!=30522:
        raise ValueError('Unexpected encoder vocabulary')
    header={'hidden':384,'heads':12,'layers':6,'maxTokens':max_tokens,'vocab':words,'tensors':tensors,'dataStart':0}
    for _ in range(3):  # dataStart depends on the header's own length
        text=json.dumps(header,separators=(',',':')).encode('utf8')
        header['dataStart']=-(-(8+len(text))//4)*4
    text=json.dumps(header,separators=(',',':')).encode('utf8')
    head=struct.pack('<II',0x434e4554,len(text))+text
    return head+b'\0'*(header['dataStart']-len(head))+b''.join(parts)

packed=assets/'encoder.bin'
packed_digest='ac9d39d8ebc3e2895afc95eaf23ef789f05dac0681c5606b8220c2d3f68e748e'
if not packed.is_file() or hashlib.sha256(packed.read_bytes()).hexdigest()!=packed_digest:
    print('Converting the sentence encoder',flush=True)
    packed.write_bytes(convert_encoder(encoder_weights,encoder_vocab))
encoder=packed.read_bytes()
if hashlib.sha256(encoder).hexdigest()!=packed_digest:
    print('Encoder file hash',hashlib.sha256(encoder).hexdigest())
    raise ValueError('The converted encoder does not match the pinned hash')
(dist/'encoder.bin').write_bytes(encoder)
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
scripts=[lex_js]+[read(src/(name+'.js')) for name in ('acoustics','language','encoder','head','examples','record','app')]
page=read(src/'layout.html')
def block(ident,raw):
    return '<script type="application/octet-stream" id="'+ident+'">'+b64(raw)+'</script>'
def code(js):
    if '</script' in js.lower():
        raise ValueError('Unexpected end of script tag')
    return '<script>\n"use strict";\n'+js+'\n</script>'
legal='\n\n'.join(p.name+'\n'+read(p) for p in sorted((root/'licenses').glob('*.txt')))
page=page.replace('<!--CSS-->','<style>'+read(src/'orb.css')+read(src/'style.css')+'</style>')
page=page.replace('<!--NOTICES-->',html.escape(legal))
page=page.replace('<!--BUNDLE-->',block('workerJS',glue+b'\n'+(src/'decode.js').read_bytes())+block('binary',wasm)+block('weights',model.read_bytes())+block('encoder',encoder)+code('\n'.join(scripts)))
(dist/'Tavi.html').write_bytes(page.encode('utf-8'))
(dist/'Tavi-Windows.zip').unlink(missing_ok=True)  # Replaced by Tavi.zip, which also runs on macOS.
with zipfile.ZipFile(dist/'Tavi.zip','w',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
    for p in [dist/'Tavi.html',root/'Start-Tavi.cmd',root/'Start-Tavi.command',root/'README.md']:
        z.write(p,p.name)  # Keeps the launcher's executable bit for macOS.
print('Built dist/Tavi.html and dist/Tavi.zip')
