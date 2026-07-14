import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template

app = Flask(__name__)

# Atom feed namespace
ATOM_NS = {'atom': 'http://www.w3.org/2005/Atom'}

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=15) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        entries = []
        for entry in root.findall('atom:entry', ATOM_NS):
            title = entry.find('atom:title', ATOM_NS)
            id_val = entry.find('atom:id', ATOM_NS)
            updated = entry.find('atom:updated', ATOM_NS)
            link_elem = entry.find('atom:link', ATOM_NS)
            content = entry.find('atom:content', ATOM_NS)
            
            link_href = ""
            if link_elem is not None:
                link_href = link_elem.attrib.get('href', '')
                
            entries.append({
                'id': id_val.text if id_val is not None else '',
                'title': title.text if title is not None else '',
                'updated': updated.text if updated is not None else '',
                'link': link_href,
                'content': content.text if content is not None else ''
            })
            
        return jsonify({
            'status': 'success',
            'releases': entries
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
