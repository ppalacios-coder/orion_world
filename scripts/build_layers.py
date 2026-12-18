"""Extract static map layers for the Guatemala City metro from Overture Maps.

Overture is an open dataset on public S3 (no key needed). Boundaries and roads
are derived from OpenStreetMap (ODbL); places come from Overture's places theme
(CDLA-Permissive-2.0). Only the parquet row groups whose bbox overlaps the metro
area are downloaded, so a full run takes seconds and a few hundred MB of range reads.

    pip install pyarrow shapely
    python scripts/build_layers.py            # writes public/data/*.geojson

Set OVERTURE_RELEASE to pin another release.
"""
import json, os, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import mapping, shape
from shapely.ops import linemerge, unary_union

RELEASE = os.environ.get('OVERTURE_RELEASE', '2026-12-16.0')
BBOX = (-90.75, 14.45, -90.35, 14.78)  # keep in sync with METRO_BOUNDS in src/config.js
OUT = Path(__file__).resolve().parent.parent / 'public' / 'data'

proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': proxy} if proxy else {}))


def scan(theme, typ, columns):
    """Read rows whose bbox intersects BBOX, using row-group statistics to skip the rest."""
    x0, y0, x1, y1 = BBOX
    base = f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}/'
    files = [f.path for f in s3.get_file_info(fs.FileSelector(base))]

    def col_stats(rg, name):
        for i in range(rg.num_columns):
            if rg.column(i).path_in_schema == name:
                return rg.column(i).statistics

    def one(path):
        f = pq.ParquetFile(path, filesystem=s3)
        keep = []
        for r in range(f.metadata.num_row_groups):
            rg = f.metadata.row_group(r)
            a, b, c, d = (col_stats(rg, f'bbox.{k}') for k in ('xmin', 'ymin', 'xmax', 'ymax'))
            if not (a.min > x1 or c.max < x0 or b.min > y1 or d.max < y0):
                keep.append(r)
        if not keep:
            return None
        t = f.read_row_groups(keep, columns=columns + ['bbox'])
        bb = t['bbox']
        f_ = lambda k: pc.struct_field(bb, k)
        m = pc.and_(pc.and_(pc.less_equal(f_('xmin'), x1), pc.greater_equal(f_('xmax'), x0)),
                    pc.and_(pc.less_equal(f_('ymin'), y1), pc.greater_equal(f_('ymax'), y0)))
        return t.filter(m)

    with ThreadPoolExecutor(8) as ex:
        tables = [t for t in ex.map(one, files) if t is not None]
    return pa.concat_tables(tables).to_pylist()


def rnd(o, nd=5):
    if isinstance(o, float):
        return round(o, nd)
    if isinstance(o, (list, tuple)):
        return [rnd(x, nd) for x in o]
    if isinstance(o, dict):
        return {k: rnd(v, nd) for k, v in o.items()}
    return o


def write(name, features):
    OUT.mkdir(parents=True, exist_ok=True)
    fc = {'type': 'FeatureCollection', 'features': [rnd(f) for f in features]}
    p = OUT / f'{name}.geojson'
    p.write_text(json.dumps(fc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{p.name}: {len(features)} features, {p.stat().st_size / 1024:.0f} KB')


def name_of(r):
    return (r.get('names') or {}).get('primary')


def boundaries():
    rows = scan('divisions', 'division_area', ['id', 'names', 'subtype', 'class', 'region', 'geometry'])
    rows = [r for r in rows if r['class'] == 'land' and r['region'] == 'GT-01']
    munis, zones = [], []
    for r in rows:
        g = wkb.loads(r['geometry'])
        n = name_of(r)
        if r['subtype'] == 'county':
            munis.append({'type': 'Feature', 'properties': {'name': n},
                          'geometry': mapping(g.simplify(0.0004, preserve_topology=True))})
        elif r['subtype'] == 'locality' and n and re.match(r'^Zona \d+', n):
            m = re.match(r'^Zona (\d+)(?: de (.+))?$', n)
            zones.append({'type': 'Feature',
                          'properties': {'name': n, 'zone': int(m.group(1)),
                                         'municipio': None,
                                         'label': f'Z{m.group(1)}'},
                          'geometry': mapping(g.simplify(0.0002, preserve_topology=True))})
    # Overture names zones as "Zona N" or "Zona N de <municipio>"; set the municipio from geometry instead.
    for z in zones:
        z['properties']['municipio'] = municipio_at(munis, shape(z['geometry']).representative_point())
    write('municipios', munis)
    write('zonas', zones)
    return munis


def municipio_at(munis, pt):
    for m in munis:
        if shape(m['geometry']).contains(pt):
            return m['properties']['name']
    return None


ROAD_CLASSES = {'motorway': 1, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4}


def roads():
    rows = scan('transportation', 'segment', ['id', 'names', 'subtype', 'class', 'geometry'])
    groups = {}
    for r in rows:
        if r['subtype'] != 'road' or r['class'] not in ROAD_CLASSES:
            continue
        groups.setdefault((r['class'], name_of(r) or ''), []).append(wkb.loads(r['geometry']))
    feats = []
    for (cls, name), geoms in groups.items():
        u = unary_union(geoms)
        merged = (linemerge(u) if u.geom_type == 'MultiLineString' else u).simplify(0.00005)
        feats.append({'type': 'Feature', 'properties': {'class': cls, 'rank': ROAD_CLASSES[cls], 'name': name or None},
                      'geometry': mapping(merged)})
    feats.sort(key=lambda f: -f['properties']['rank'])  # major roads drawn last
    write('roads', feats)


POI_CATEGORIES = {
    'school': {'school', 'private_school', 'public_school', 'religious_school', 'high_school',
               'elementary_school', 'middle_school', 'preschool'},
    'university': {'college_university'},
    'hospital': {'hospital'},
    'mall': {'shopping_mall'},
    'transit': {'bus_station', 'train_station', 'metro_station', 'light_rail_and_subway_stations',
                'public_transportation'},
}
MIN_CONFIDENCE = 0.5


def pois(munis):
    rows = scan('places', 'place', ['id', 'names', 'taxonomy', 'confidence', 'operating_status', 'geometry'])
    lookup = {t: k for k, ts in POI_CATEGORIES.items() for t in ts}
    feats = []
    for r in rows:
        prim = (r.get('taxonomy') or {}).get('primary')
        kind = lookup.get(prim)
        if not kind or (r['confidence'] or 0) < MIN_CONFIDENCE or r['operating_status'] not in (None, 'open'):
            continue
        g = wkb.loads(r['geometry'])
        muni = municipio_at(munis, g)
        if muni is None:  # outside Guatemala department (e.g. Antigua): keep the layer metro-only
            continue
        feats.append({'type': 'Feature', 'geometry': mapping(g),
                      'properties': {'kind': kind, 'name': name_of(r), 'type': prim,
                                     'municipio': muni,
                                     'confidence': round(r['confidence'], 2)}})
    write('pois', feats)


if __name__ == '__main__':
    print(f'Overture release {RELEASE}, bbox {BBOX}')
    munis = boundaries()
    roads()
    pois(munis)
