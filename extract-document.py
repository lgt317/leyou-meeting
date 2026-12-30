"""Read a bounded attachment from stdin. No Office application, downloads or temp files."""
import sys, io, re, json, zipfile, posixpath

class Problem(Exception):
    pass

def require(ok, message):
    if not ok:
        raise Problem(message)

lines = []
length = 0
def emit(s):
    global length
    s = s.replace('\x00', '').replace('\r\n','\n').replace('\r','\n').strip()
    if not s:
        return
    length += len(s) + bool(lines)
    require(length <= 48000, '文档超过 4.8 万字，请拆分后再添加。')
    lines.append(s)

def pdf(raw):
    import pypdfium2 as pdfium
    require(b'%PDF-' in raw[:1024], '文件不是有效的 PDF。')
    doc = pdfium.PdfDocument(raw)
    try:
        require(0 < len(doc) <= 500, 'PDF 请控制在 500 页以内。')
        blank = []
        for n in range(len(doc)):
            page = doc[n]
            try:
                text = page.get_textpage()
                try:
                    require(text.count_chars() <= 200000, '单页文字过多，请拆分 PDF。')
                    s = text.get_text_bounded().strip()
                finally:
                    text.close()
            finally:
                page.close()
            if s:
                emit(f'第 {n+1} 页\n{s}')
            else:
                blank.append(str(n+1))
        require(lines, 'PDF 没有可提取的文字。扫描件请先识别文字，或把页面作为图片发送。')
        if blank:
            emit('未提取到文字的页码：'+ '、'.join(blank))
    finally:
        doc.close()

def office(raw, ext):
    from lxml import etree as ET
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries = z.infolist()
        require(len(entries)<=3000 and sum(e.file_size for e in entries)<=64*1024**2,
                '解压后的文档过大，请拆分。')
        require(all(not (e.flag_bits & 1) and not e.filename.lower().endswith('vbaproject.bin') for e in entries),
                '请使用无密码、无宏的文档。')
        def xml(path):
            data = z.read(path)
            tree = ET.fromstring(data, ET.XMLParser(resolve_entities=False, load_dtd=False, no_network=True))
            require(not tree.getroottree().docinfo.doctype, '不支持带外部声明的文档。')
            return tree
        def text(el):
            return ''.join(t.text or '' for t in el.iter('{*}t'))
        if ext=='docx':
            body = xml('word/document.xml').find('{*}body')
            for block in body:
                if block.tag.endswith('}tbl'):
                    for row in block.findall('{*}tr'):
                        emit(' | '.join(text(cell) for cell in row.findall('{*}tc')))
                else:
                    for p in block.iter('{*}p'):
                        emit(text(p))
            return
        if ext=='pptx':
            pages=sorted((int(m[1]),p) for p in z.namelist() if (m:=re.fullmatch(r'ppt/slides/slide(\d+)\.xml',p)))
            for n,path in pages:
                s='\n'.join(text(p) for p in xml(path).iter('{*}p')).strip()
                if s:
                    emit(f'幻灯片 {n}\n{s}')
            return
        # Use stored values only. Never recalculate formulas or resolve external targets.
        shared=[text(el) for el in xml('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in z.namelist() else []
        targets={rel.get('Id'):rel.get('Target') for rel in xml('xl/_rels/workbook.xml.rels')
                 if rel.get('TargetMode')!='External' and rel.get('Type','').endswith('/worksheet')}
        for sheet in xml('xl/workbook.xml').iter('{*}sheet'):
            if sheet.get('state','visible')!='visible':
                continue
            rel=next((v for k,v in sheet.items() if k.endswith('}id')),None)
            if rel not in targets:
                continue
            path=posixpath.normpath(posixpath.join('xl',targets[rel])).lstrip('/')
            require(path.startswith('xl/worksheets/'), '工作表路径无效。')
            sheetxml=xml(path)
            hidden=[(int(c.get('min')),int(c.get('max'))) for c in sheetxml.iter('{*}col') if c.get('hidden') in ('true','1')]
            require(len(hidden)<=1024, '表格隐藏列过多，请先整理工作表。')
            title=sheet.get('name','')
            for row in sheetxml.iter('{*}row'):
                if row.get('hidden') in ('true','1'):
                    continue
                values=[]
                for cell in row.findall('{*}c'):
                    ref=cell.get('r','')
                    if hidden:
                        col=0
                        for c in ref:
                            if not c.isalpha():
                                break
                            col=col*26+ord(c)-64
                        if any(a<=col<=b for a,b in hidden):
                            continue
                    typ=cell.get('t')
                    value=cell.findtext('{*}v','')
                    if typ=='s':
                        value=shared[int(value)]
                    elif typ=='inlineStr':
                        value=text(cell)
                    elif typ=='b':
                        value='TRUE' if value=='1' else 'FALSE'
                    elif not value and cell.find('{*}f') is not None:
                        value='[未计算公式] ='+(cell.findtext('{*}f') or '')
                    if value:
                        values.append(ref+'='+value)
                if values:
                    if title:
                        emit('工作表：'+title)
                        title=''
                    emit(' | '.join(values))

try:
    data=sys.stdin.buffer.read(12*1024**2+1)
    require(0<len(data)<=12*1024**2,'单个文档须非空且不超过 12 MB。')
    ext=sys.argv[1]
    if ext=='pdf':
        pdf(data)
    elif ext in ('docx','xlsx','pptx'):
        office(data,ext)
    else:
        encodings=['utf-16'] if data.startswith((b'\xff\xfe',b'\xfe\xff')) else ['utf-8-sig','gb18030']
        for enc in encodings:
            try:
                content=data.decode(enc)
                break
            except UnicodeError:
                continue
        else:
            raise Problem('文字编码无法识别，请另存为 UTF-8。')
        require(not re.search(r'[\x00-\x08\x0e-\x1f]',content),'请选择有效的文本文件。')
        emit(content)
    require(lines,'没有可提取的正文，请检查文档或改用图片。')
    print(json.dumps({'text':'\n'.join(lines)},ensure_ascii=False))
except Problem as e:
    print(json.dumps({'error':str(e)},ensure_ascii=False))
except ImportError:
    print(json.dumps({'error':'本机缺少该格式的读取组件，请另存为文本文件。'},ensure_ascii=False))
except Exception:
    print(json.dumps({'error':'无法读取文件，请检查格式、密码或文件是否完整。'},ensure_ascii=False))
