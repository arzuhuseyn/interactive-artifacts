"""Check the distributed HTML as it appears to a crawler without JavaScript."""
import hashlib
import json
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET


class Head(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.fields = {}
        self.reading = None
        self.feed(path.read_text().split('</head>')[0])

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'meta':
            field = values.get('name') or values.get('property')
            if field:
                assert field not in self.fields, field
                self.fields[field] = values['content']
        if tag == 'link' and values['rel'] == 'canonical':
            assert 'canonical' not in self.fields
            self.fields['canonical'] = values['href']
        if tag == 'title' or values.get('type') == 'application/ld+json':
            self.reading = tag

    def handle_endtag(self, tag):
        if self.reading == tag:
            self.reading = None

    def handle_data(self, data):
        if self.reading:
            self.fields[self.reading] = data


site = Path('.build/site')
homepage = (site/'index.html').read_text()
for asset in ('style.css', 'site.js', 'create.js'):
    version = hashlib.sha256((site/asset).read_bytes()).hexdigest()[:16]
    assert f'"{asset}?v={version}"' in homepage, asset
    assert f'"{asset}"' not in homepage, asset
base = 'https://iafiles.com/'
assert 'Sitemap: '+base+'sitemap.xml' in (site/'robots.txt').read_text()
manifest = json.loads((site/'site.webmanifest').read_text())
assert (site/manifest['icons'][0]['src'].lstrip('/')).is_file()
urls = [e.text for e in ET.parse(site/'sitemap.xml').iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')]
seen = set()
titles = set()
for page in site.glob('*.html'):
    head = Head(page).fields
    if page.name in ('frame.html', 'web-frame.html', 'connected-frame.html', 'afterimage.html', 'video.html'):
        assert head['robots'] == 'noindex'
        continue
    url = base + ('' if page.name == 'index.html' else page.name)
    graph = json.loads(head['script'])
    assert url == head['canonical'] == head['og:url'] == graph['url']
    assert head['title'] == head['og:title'] == head['twitter:title'] == graph['name']
    assert head['description'] == head['og:description'] == head['twitter:description'] == graph['description']
    assert head['twitter:card'] == 'summary_large_image'
    assert head['og:image:alt'] == head['twitter:image:alt']
    assert head['og:image'] == head['twitter:image'] == graph['image'] == base+'social/'+page.stem+'.png'
    assert (site/'social'/(page.stem+'.png')).is_file()
    assert head['title'] not in titles
    titles.add(head['title'])
    seen.add(url)
assert sorted(seen) == sorted(urls)
assert all(base+path.stem+'.html' in seen for path in (site/'gallery').glob('*.ia'))
print('PASS sitemap, canonical URLs, social cards and structured data for',len(seen),'pages')
