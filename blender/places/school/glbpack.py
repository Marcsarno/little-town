"""Shrink the exported GLB: COLOR_0 float -> UNSIGNED_BYTE normalized VEC4 (core glTF 2.0) and NORMAL
float -> BYTE normalized VEC3 with a 4-byte stride (KHR_mesh_quantization, which three.js's GLTFLoader
and Blender's importer both read). Positions, UVs and indices are copied unchanged.
    python3 glbpack.py <in.glb> [<out.glb>]"""
import json
import struct
import sys


def pack(src, dst=None):
    dst = dst or src
    b = open(src, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', b[off:off + 4])[0]
    bin_ = b[off + 8:off + 8 + bl]
    colour_acc, normal_acc = set(), set()
    for m in j['meshes']:
        for p in m['primitives']:
            a = p['attributes'].get('COLOR_0')
            if a is not None:
                colour_acc.add(a)
            a = p['attributes'].get('NORMAL')
            if a is not None:
                normal_acc.add(a)
    conv = colour_acc | normal_acc
    views = j['bufferViews']
    out = bytearray()
    new_views = []
    vmap = {}

    def add(data, target=None, stride=None):
        while len(out) % 4:
            out.append(0)
        v = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)}
        if target:
            v['target'] = target
        if stride:
            v['byteStride'] = stride
        out.extend(data)
        new_views.append(v)
        return len(new_views) - 1
    used_by_colour = {j['accessors'][a]['bufferView'] for a in conv}
    shared = {}
    for i, acc in enumerate(j['accessors']):
        bv = acc.get('bufferView')
        if bv is not None and i not in conv:
            shared.setdefault(bv, []).append(i)
    for i, v in enumerate(views):
        if i in used_by_colour and i not in shared:
            continue
        s = v.get('byteOffset', 0)
        vmap[i] = add(bin_[s:s + v['byteLength']], v.get('target'), v.get('byteStride'))
    for i, acc in enumerate(j['accessors']):
        if 'bufferView' in acc and i not in conv:
            acc['bufferView'] = vmap[acc['bufferView']]
    for a in normal_acc:
        acc = j['accessors'][a]
        v = views[acc['bufferView']]
        assert acc['componentType'] == 5126 and acc['type'] == 'VEC3'
        stride = v.get('byteStride', 12)
        base = v.get('byteOffset', 0) + acc.get('byteOffset', 0)
        data = bytearray()
        for k in range(acc['count']):
            x, y, z = struct.unpack_from('<3f', bin_, base + k * stride)
            data.extend(struct.pack('<4b', *[max(-127, min(127, int(round(c * 127)))) for c in (x, y, z)], 0))
        acc['bufferView'] = add(bytes(data), 34962, 4)
        acc['componentType'] = 5120
        acc['normalized'] = True
        acc.pop('byteOffset', None)
        acc.pop('min', None)
        acc.pop('max', None)
    if normal_acc:
        for key in ('extensionsUsed', 'extensionsRequired'):
            j.setdefault(key, [])
            if 'KHR_mesh_quantization' not in j[key]:
                j[key].append('KHR_mesh_quantization')
    for a in colour_acc:
        acc = j['accessors'][a]
        v = views[acc['bufferView']]
        n = {'VEC3': 3, 'VEC4': 4}[acc['type']]
        ct = acc['componentType']
        fmt, size, scale = {5126: ('f', 4, 1.0), 5123: ('H', 2, 1 / 65535.0), 5121: ('B', 1, 1 / 255.0)}[ct]
        stride = v.get('byteStride', size * n)
        base = v.get('byteOffset', 0) + acc.get('byteOffset', 0)
        data = bytearray()
        for k in range(acc['count']):
            vals = [x * scale for x in struct.unpack_from('<%d%s' % (n, fmt), bin_, base + k * stride)]
            q = [max(0, min(255, int(round(x * 255)))) for x in vals]
            if n == 3:
                q.append(255)
            data.extend(bytes(q))
        acc['bufferView'] = add(bytes(data), 34962)
        acc['componentType'] = 5121
        acc['normalized'] = True
        acc['type'] = 'VEC4'
        acc.pop('byteOffset', None)
        acc.pop('min', None)
        acc.pop('max', None)
    while len(out) % 4:
        out.append(0)
    j['bufferViews'] = new_views
    j['buffers'] = [{'byteLength': len(out)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    total = 12 + 8 + len(js) + 8 + len(out)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack('<II', len(out), 0x004E4942))
        f.write(out)
    return len(b), total


if __name__ == '__main__':
    a, b = pack(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
    print('packed %d -> %d bytes' % (a, b))
