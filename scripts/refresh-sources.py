"""Build the searchable snapshot from AC's public sources and an optional verified TASB export."""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
from html.parser import HTMLParser
from http.client import IncompleteRead
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urljoin
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
AC = 'https://www.actx.edu'
TASB = 'https://pol.tasb.org/PolicyOnline?key=1003'
SOURCES = [
    ('board', 'Board Policy Manual', '/president/board-policy-manual', 'Board of Regents'),
    ('handbook', 'Employee Handbook', '/hr/employee-handbook', 'Human Resources'),
    ('academic', 'Academic Affairs Manual', '/ie/academic-affairs-manual', 'Academic Affairs'),
    ('constitution', 'Faculty Senate Constitution', '/fac_senate/faculty-senate-constitution', 'Faculty Senate'),
    ('bylaws', 'Faculty Senate Bylaws', '/fac_senate/faculty-senate-bylaws', 'Faculty Senate'),
]


class MainContent(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.sections = []
        self.headings = []
        self.heading = None
        self.hrefs = []
        self.parts = []
        self.skip = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'div':
            if self.depth or attrs.get('id') == 'text_only-text1':
                self.depth += 1
        if not self.depth:
            return
        if tag in {'script', 'style'}:
            self.skip = True
        if tag == 'a' and attrs.get('href'):
            self.hrefs.append(attrs['href'].strip())
        if tag in {'h2', 'h3'}:
            self.flush()
            self.heading = []
        if tag in {'p', 'li', 'br', 'ol', 'ul', 'div'}:
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if tag in {'script', 'style'}:
            self.skip = False
        if tag in {'h2', 'h3'} and self.heading is not None:
            self.headings.append(' '.join(''.join(self.heading).split()))
            self.heading = None
        if tag in {'p', 'li', 'ol', 'ul', 'div'}:
            self.parts.append('\n')
        if tag == 'div':
            self.depth -= 1
            if not self.depth:
                self.flush()

    def handle_data(self, data):
        if self.depth and not self.skip:
            (self.heading if self.heading is not None else self.parts).append(data)

    def flush(self):
        body = '\n'.join(line for line in (' '.join(line.split()) for line in ''.join(self.parts).splitlines()) if line)
        if body:
            self.sections.append((self.headings[-1] if self.headings else 'Overview', body))
        self.parts.clear()


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=35) as response:
                return response.read(), response.headers.get('Last-Modified')
        except IncompleteRead:
            if attempt == 2:
                raise


def pdf_pages(data, directory):
    if not data.startswith(b'%PDF-'):
        raise ValueError('Expected PDF input')
    path = directory / 'source.pdf'
    path.write_bytes(data)
    extracted = subprocess.check_output(['pdftotext', '-enc', 'UTF-8', str(path), '-'], text=True)
    pages = extracted.removesuffix('\f').split('\f')
    if not any(page.strip() for page in pages):
        raise ValueError('PDF has no text layer')
    return pages


def chunks(body):
    # Retain every word in source order. Break long blocks on nearby whitespace.
    words = body.split()
    for start in range(0, len(words), 130):
        yield ' '.join(words[start:start + 155])


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--board-pdf', type=Path, help='Verified current, complete TASB export with a text layer')
    args.add_argument('--board-edition', help='Edition or export date confirmed by the source owner')
    args = args.parse_args()
    if bool(args.board_pdf) != bool(args.board_edition):
        raise SystemExit('Provide both --board-pdf and --board-edition.')
    docs, passages = [], []
    with TemporaryDirectory() as tmp:
        for key, title, path, owner in SOURCES:
            landing = AC + path
            original, modified = fetch(landing)
            parser = MainContent()
            parser.feed(original.decode('utf-8'))
            url, edition = landing, None
            if key in {'handbook', 'academic'}:
                pattern = r'employee.handbook.*\.pdf$' if key == 'handbook' else r'AAM.*\.pdf$'
                links = [link for link in parser.hrefs if re.search(pattern, link, re.I)]
                if len(links) != 1:
                    raise ValueError(f'Expected one official PDF link for {title}, got {links!r}')
                url = urljoin(landing, links[0])
                original, modified = fetch(url)
            if key == 'board':
                if TASB not in parser.hrefs:
                    raise ValueError('AC Board Policy Manual destination changed.')
                url = TASB
                edition = args.board_edition
                if args.board_pdf:
                    original = args.board_pdf.read_bytes()
                    modified = None
            is_pdf = key in {'handbook', 'academic'} or (key == 'board' and args.board_pdf)
            missing = []
            if is_pdf:
                pages = pdf_pages(original, Path(tmp))
                missing = [num for num, page in enumerate(pages, 1) if not page.strip()]
                sections = [(f'PDF page {num}', page, num) for num, page in enumerate(pages, 1) if page.strip()]
            elif key == 'board':
                sections = []
            else:
                sections = [(heading, body, None) for heading, body in parser.sections]
                if not sections:
                    raise ValueError(f'No body text found for {title}.')
            docs.append(dict(id=key, title=title, owner=owner, url=url, landing=landing, indexed=bool(sections),
                             edition=edition, missingPages=missing, lastModified=modified if sections else None,
                             sha256=sha256(original).hexdigest() if sections else None))
            for heading, body, page in sections:
                source_url = f'{url}#page={page}' if page and key != 'board' else url
                for passage in chunks(body):
                    passages.append(dict(id=f'{key}-{len(passages) + 1}', doc=key, locator=heading,
                                         url=source_url, text=passage))
    payload = dict(retrieved=datetime.now(timezone.utc).date().isoformat(), documents=docs, passages=passages)
    output = ROOT / 'src' / 'corpus.json'
    temporary = output.with_suffix('.tmp')
    temporary.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n')
    temporary.replace(output)
    for doc in docs:
        count = sum(p['doc'] == doc['id'] for p in passages)
        print(doc['title'], count, 'passages', 'pages without extractable text:', doc['missingPages'])


if __name__ == '__main__':
    main()
