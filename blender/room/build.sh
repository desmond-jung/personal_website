#!/bin/bash
# Builds everything in assets/room/ from scratch. Needs Blender 5.3 with an NVIDIA card, and Python with numpy, scipy and Pillow.
# About five minutes. f1.glb and fury.glb come from export_toys.js. SP is the number of samples: 60 is enough for a look.
set -e
cd "$(dirname "$0")"
BLENDER="${BLENDER:-C:/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
python get.py
python prep.py
python car_gen.py                                                        # the car's body and its maps
"$BLENDER" -b -P room.py                           # the room: room.blend, and three pictures of it (r0-r2.png)
SP="${SP:-700}" "$BLENDER" -b room.blend -P bake.py                      # its light, as pictures: out/
python ship.py out ../../assets/room
