import bpy
def gpu(samples=64,denoise=True):
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='OPTIX'; p.get_devices()
    for d in p.devices: d.use=d.type=='OPTIX'
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='GPU'; s.cycles.samples=samples; s.cycles.use_denoising=denoise
    s.view_settings.view_transform='AgX'; s.view_settings.exposure=.35
    try: s.view_settings.look='AgX - Medium High Contrast'
    except Exception as e: print('look',e,[i.identifier for i in s.view_settings.bl_rna.properties['look'].enum_items])
    return s
