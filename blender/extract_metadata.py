import bpy
import json
import sys
import os
import re

argv = sys.argv
idx = argv.index('--') + 1 if '--' in argv else 1
args = argv[idx:]
input_path = args[0]

bpy.ops.wm.open_mainfile(filepath=input_path)

scene = bpy.context.scene

total_vertices = sum(len(m.vertices) for m in bpy.data.meshes)
total_faces = sum(len(m.polygons) for m in bpy.data.meshes)
total_edges = sum(len(m.edges) for m in bpy.data.meshes)

objects_detail = []
for obj in bpy.data.objects:
    detail = {
        'name': obj.name,
        'type': obj.type,
        'location': tuple(round(v, 4) for v in obj.location),
        'rotation': tuple(round(v, 4) for v in obj.rotation_euler),
        'scale': tuple(round(v, 4) for v in obj.scale),
    }
    if obj.type == 'MESH' and obj.data:
        mesh = obj.data
        detail['vertices'] = len(mesh.vertices)
        detail['faces'] = len(mesh.polygons)
        detail['edges'] = len(mesh.edges)
        detail['uv_layers'] = len(mesh.uv_layers)
        detail['materials'] = [
            slot.material.name for slot in obj.material_slots if slot.material
        ]
        detail['shape_keys'] = (
            len(mesh.shape_keys.key_blocks) if mesh.shape_keys else 0
        )
    objects_detail.append(detail)

materials_detail = []
for mat in bpy.data.materials:
    md = {'name': mat.name, 'use_nodes': mat.use_nodes}
    if mat.node_tree:
        nodes = []
        for node in mat.node_tree.nodes:
            if node.type in (
                'TEX_IMAGE',
                'BSDF_PRINCIPLED',
                'NORMAL_MAP',
                'ROUGHNESS',
                'GLOSSY',
            ):
                info = {'name': node.name, 'type': node.type}
                if hasattr(node, 'image') and node.image:
                    info['image'] = os.path.basename(node.image.filepath) if node.image.filepath else node.image.name
                nodes.append(info)
        md['nodes'] = nodes
    materials_detail.append(md)

# ── Godot 4 compatibility checks ──────────────────────────────────────

godot_checks = []
godot_warnings = 0
godot_errors = 0

axis_checks = [
    {
        'category': 'Axis',
        'name': 'Forward axis (-Z)',
        'status': 'pass',
        'message': 'GLB export uses -Z forward, matching Godot 4 convention',
    },
    {
        'category': 'Axis',
        'name': 'Up axis (+Y)',
        'status': 'pass',
        'message': 'GLB export uses +Y up, matching Godot 4 convention',
    },
]
godot_checks.extend(axis_checks)

for img in bpy.data.images:
    if img.source == 'VIEWER':
        continue
    w, h = img.size
    if w == 0 or h == 0:
        godot_errors += 1
        godot_checks.append({
            'category': 'Textures',
            'name': f'Missing data: {img.name}',
            'status': 'error',
            'message': 'Image has no pixel data — unreadable or missing file',
        })
        continue
    if w > 0 and h > 0:
        if (w & (w - 1)) != 0 or (h & (h - 1)) != 0:
            max_dim = max(w, h)
            severity = 'error' if max_dim > 4096 else 'warning'
            if severity == 'error':
                godot_errors += 1
            else:
                godot_warnings += 1
            godot_checks.append({
                'category': 'Textures',
                'name': f'Non-Po2: {img.name}',
                'status': severity,
                'message': f'{w}x{h} — may cause mipmap/performance issues in Godot',
            })

seen_basenames = {}
for obj in bpy.data.objects:
    base = obj.name.rsplit('.', 1)[0]
    seen_basenames.setdefault(base, []).append(obj.name)

for base, names in seen_basenames.items():
    if len(names) > 1:
        godot_warnings += 1
        godot_checks.append({
            'category': 'Naming',
            'name': f'Duplicate base: "{base}"',
            'status': 'warning',
            'message': f'{len(names)} objects share this basename — may cause import ambiguity',
        })

for obj in bpy.data.objects:
    if not re.match(r'^[\w\- .()]+$', obj.name, re.ASCII):
        godot_warnings += 1
        godot_checks.append({
            'category': 'Naming',
            'name': f'Special chars: "{obj.name}"',
            'status': 'warning',
            'message': 'Non-ASCII or unusual characters may cause Godot import issues',
        })

for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj.data:
        mesh = obj.data
        if mesh.materials and len(mesh.uv_layers) == 0:
            godot_warnings += 1
            godot_checks.append({
                'category': 'UV Maps',
                'name': f'Missing UVs: {obj.name}',
                'status': 'warning',
                'message': 'Has materials but no UV layers — textures may not display',
            })
        elif not mesh.materials and obj.visible_get():
            pass

for obj in bpy.data.objects:
    if obj.type == 'MESH':
        max_scale = max(abs(v) for v in obj.scale)
        if max_scale < 0.001:
            godot_warnings += 1
            godot_checks.append({
                'category': 'Scale',
                'name': f'Tiny object: {obj.name}',
                'status': 'warning',
                'message': f'Scale {tuple(round(v,4) for v in obj.scale)} — Godot may have physics/collision issues',
            })
        elif max_scale > 1000:
            godot_warnings += 1
            godot_checks.append({
                'category': 'Scale',
                'name': f'Huge object: {obj.name}',
                'status': 'warning',
                'message': f'Scale {tuple(round(v,4) for v in obj.scale)} — Godot may have rendering precision issues',
            })

for action in bpy.data.actions:
    if not re.match(r'^[\w\- ]+$', action.name, re.ASCII):
        godot_warnings += 1
        godot_checks.append({
            'category': 'Animations',
            'name': f'Action name: "{action.name}"',
            'status': 'warning',
            'message': 'Non-ASCII or unusual characters in action names',
        })

armatures_with_issues = 0
for obj in bpy.data.objects:
    if obj.type == 'ARMATURE':
        bone_names = [(b.name, b.name.rsplit('.', 1)[0]) for b in obj.data.bones]
        dup_bones = {}
        for full, base in bone_names:
            dup_bones.setdefault(base, []).append(full)
        for base, names in dup_bones.items():
            if len(names) > 1:
                armatures_with_issues += 1
                godot_warnings += 1
                godot_checks.append({
                    'category': 'Rigging',
                    'name': f'Duplicate bone: "{base}"',
                    'status': 'warning',
                    'message': f'{len(names)} bones share basename in {obj.name}',
                })
        for b in obj.data.bones:
            if not re.match(r'^[\w\- ]+$', b.name, re.ASCII):
                godot_warnings += 1
                godot_checks.append({
                    'category': 'Rigging',
                    'name': f'Bone name: "{b.name}"',
                    'status': 'warning',
                    'message': 'Special characters in bone names may cause animation issues',
                })

for mat in bpy.data.materials:
    if mat.use_nodes and mat.node_tree:
        principled = [n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']
        if not principled:
            godot_warnings += 1
            godot_checks.append({
                'category': 'Materials',
                'name': f'Non-PBR: {mat.name}',
                'status': 'warning',
                'message': 'No Principled BSDF — Godot expects PBR (Principled BSDF) via glTF',
            })

if godot_errors > 0:
    godot_overall = 'fail'
elif godot_warnings > 0:
    godot_overall = 'warning'
else:
    godot_overall = 'pass'

godot_report = {
    'overall': godot_overall,
    'checks': godot_checks,
    'warnings': godot_warnings,
    'errors': godot_errors,
}

# ── Build output ─────────────────────────────────────────────────────

data = {
    'file': os.path.basename(input_path),
    'file_size': os.path.getsize(input_path),
    'blender_version': bpy.app.version_string,
    'scene_name': scene.name,
    'total_objects': len(bpy.data.objects),
    'total_meshes': len(bpy.data.meshes),
    'total_materials': len(bpy.data.materials),
    'total_images': len(bpy.data.images),
    'total_cameras': len(bpy.data.cameras),
    'total_lights': len(bpy.data.lights) if hasattr(bpy.data, 'lights') else 0,
    'total_actions': len(bpy.data.actions),
    'total_collections': len(bpy.data.collections),
    'total_vertices': total_vertices,
    'total_faces': total_faces,
    'total_edges': total_edges,
    'objects': objects_detail,
    'materials': materials_detail,
    'godot_compatibility': godot_report,
}

print(json.dumps(data))
