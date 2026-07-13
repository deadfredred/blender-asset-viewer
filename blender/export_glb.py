import bpy
import sys
import os
import re

argv = sys.argv
idx = argv.index('--') + 1 if '--' in argv else 1
args = argv[idx:]

input_path = args[0]
output_path = args[1]

if not os.path.exists(input_path):
    print(f"EXPORT_ERROR:Input file not found: {input_path}")
    sys.exit(1)

bpy.ops.wm.open_mainfile(filepath=input_path)
print(f"LOADED: objects={len(bpy.data.objects)} images={len(bpy.data.images)}")

for img in list(bpy.data.images):
    name = img.name
    try:
        if img.source == 'VIEWER':
            bpy.data.images.remove(img)
            print(f"  REMOVED:{name} (viewer)")
            continue
        w = max(img.size[0], 4) if img.size[0] > 0 else 4
        h = max(img.size[1], 4) if img.size[1] > 0 else 4
        img.source = 'GENERATED'
        img.generated_width = w
        img.generated_height = h
        img.generated_color = (1.0, 0.0, 1.0, 1.0)
        img.generated_type = 'UV_GRID'
        print(f"  CONVERTED:{name} -> GENERATED {w}x{h}")
    except Exception as e:
        print(f"  SKIPPED:{name} ({e})")

os.makedirs(os.path.dirname(output_path), exist_ok=True)

export_kwargs = dict(
    filepath=output_path,
    export_format='GLB',
    export_image_format='AUTO',
    export_texcoords=True,
    export_normals=True,
    export_materials=True,
    export_animations=True,
    export_forward='-Z',
    export_up='Y',
)

attempt = 0
while True:
    attempt += 1
    try:
        result = bpy.ops.export_scene.gltf(**export_kwargs)
        print(f"EXPORT_OK:attempt={attempt} result={result}")
        break
    except Exception as e:
        msg = str(e)
        print(f"EXPORT_FAIL:attempt={attempt} error={msg}")
        removed = False

        m = re.search(r'keyword "(\w+)" unrecognized', msg)
        if m:
            key = m.group(1)
            if key in export_kwargs:
                print(f"  REMOVING:{key}={export_kwargs[key]}")
                del export_kwargs[key]
                removed = True
                continue

        for key in list(export_kwargs.keys()):
            if key in ('filepath', 'export_format', 'export_image_format'):
                continue
            val = export_kwargs[key]
            if 'expected a string enum' in msg and isinstance(val, bool):
                print(f"  REMOVING:{key}={val}")
                del export_kwargs[key]
                removed = True
                break

        if not removed:
            print(f"  UNRECOVERABLE:{msg}")
            sys.exit(1)

if not os.path.exists(output_path):
    print(f"EXPORT_ERROR:File not created at: {output_path}")
    sys.exit(1)

print(f"EXPORTED:{output_path} size={os.path.getsize(output_path)}")
sys.exit(0)
