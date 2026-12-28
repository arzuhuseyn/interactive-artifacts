"""Static discovery information. Never use visitor-supplied files for metadata."""
import json
import shutil
import struct
from html import escape
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://iafiles.com/'
NAME = 'Interactive Artifacts'
PAGES = {
    'index': ('Interactive Artifacts — The .ia file format',
              'Share games, tools and interactive stories in one .ia file. Try live examples, open a file in your browser or build your own with HTML, CSS and JavaScript.',
              'WebPage', 'Unfinished Consciousness'),
    'player': ('Web Player · Interactive Artifacts',
               'Open and inspect .ia files locally in your browser. Review the contents before playing, or try a game, simulation or interactive essay from the gallery.',
               'WebApplication', 'Night Shift'),
    'developers': ('Developer guide · Interactive Artifacts',
                   'Build, validate and publish .ia files with iactl. Explore the file format, JavaScript SDK, permissions, storage, signing and Web Player compatibility.',
                   'TechArticle', 'Daybook'),
}


def publish(out, examples):
    pages = PAGES.copy()
    player = (out/'player.html').read_text()
    for key in examples:
        with ZipFile(out/'gallery'/f'{key}.ia') as package:
            info = json.loads(package.read('manifest.json'))
        title = info['title']
        desc = info['description']
        pages[key] = (f'{title} · Interactive Artifacts', desc, 'CreativeWork', title)
        fallback = (f'<noscript><h1>{escape(title)}</h1><p>{escape(desc)}</p>'
                    f'<a download href="gallery/{key}.ia">Download {key}.ia</a>'
                    '<p>Enable JavaScript for browser playback.</p></noscript>')
        (out/f'{key}.html').write_text(player.replace('<body>', f'<body data-example="{key}">')
                                      .replace('<main>', '<main>'+fallback))

    (out/'social').mkdir()
    sitemap = ET.Element('urlset', xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
    site = {'@type': 'WebSite', '@id': BASE+'#website', 'name': NAME, 'url': BASE}
    for key, (title, desc, kind, shot) in pages.items():
        page = out/f'{key}.html'
        url = BASE if key == 'index' else BASE+page.name
        ET.SubElement(ET.SubElement(sitemap, 'url'), 'loc').text = url
        card = f'social/{key}.png'
        shutil.copyfile(ROOT/'site'/card, out/card)
        data = (out/card).read_bytes()
        if data[:8] != b'\x89PNG\r\n\x1a\n' or struct.unpack('>II', data[16:24]) != (1200, 630):
            raise ValueError(card)
        image = BASE+card
        alt = f'{title} with a preview of {shot}'
        graph = {'@context': 'https://schema.org', '@type': kind, 'name': title,
                 'description': desc, 'url': url, 'inLanguage': 'en', 'image': image,
                 'isPartOf': site}
        if key == 'player':
            graph.update(applicationCategory='MultimediaApplication', operatingSystem='Web browser')
        if key in examples:
            graph.update(encoding={'@type': 'MediaObject', 'contentUrl': BASE+f'gallery/{key}.ia'})
        tags = [
            f'<title>{escape(title)}</title>', f'<link rel="canonical" href="{url}">',
            '<link rel="apple-touch-icon" href="/mark.png">',
            '<link rel="manifest" href="/site.webmanifest">',
        ]
        for attr, values in [
            ('name', {'description': desc, 'application-name': NAME, 'theme-color': '#fafaf8',
                      'robots': 'index,follow,max-image-preview:large',
                      'twitter:card': 'summary_large_image', 'twitter:title': title,
                      'twitter:description': desc, 'twitter:image': image, 'twitter:image:alt': alt}),
            ('property', {'og:type': 'website', 'og:site_name': NAME, 'og:locale': 'en_US',
                          'og:url': url, 'og:title': title, 'og:description': desc, 'og:image': image,
                          'og:image:secure_url': image, 'og:image:type': 'image/png',
                          'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': alt}),
        ]:
            tags.extend(f'<meta {attr}="{k}" content="{escape(v)}">' for k, v in values.items())
        payload = json.dumps(graph, ensure_ascii=False).replace('<', r'\u003c')
        tags.append(f'<script type="application/ld+json">{payload}</script>')
        html = page.read_text()
        start, end = html.index('<title>'), html.index('</title>') + len('</title>')
        page.write_text(html[:start]+'\n'.join(tags)+'\n'+html[end:])

    for name in ('frame.html', 'web-frame.html', 'connected-frame.html', 'afterimage.html'):
        file = out/name
        file.write_text(file.read_text().replace('<title>', '<meta name="robots" content="noindex"><title>', 1))
    ET.indent(sitemap)
    ET.ElementTree(sitemap).write(out/'sitemap.xml', encoding='utf-8', xml_declaration=True)
    (out/'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {BASE}sitemap.xml\n')
    (out/'site.webmanifest').write_text(json.dumps({
        'name': NAME, 'short_name': 'IA', 'start_url': '/', 'display': 'browser',
        'lang': 'en', 'theme_color': '#fafaf8', 'background_color': '#fafaf8',
        'icons': [{'src': '/mark.png', 'type': 'image/png', 'sizes': '256x256'}],
    }, indent=2))
