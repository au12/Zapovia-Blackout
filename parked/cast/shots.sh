D=/home/claude/zb/cast3/hi; mkdir -p $D; cd /home/claude/zapovia-blackout/game
timeout 80 node tools/art/stage.mjs $D high full:all back:all face:all w=440
timeout 60 node tools/art/stage.mjs $D/x high 'js:(()=>{const S=window.stage;S.tick(1);S.scene.traverse(o=>{if(/^cards/.test(o.name))o.material.visible=false});return 1})()' face:hero 'js:(()=>{const S=window.stage;S.scene.traverse(o=>{if(o.isDirectionalLight)o.intensity=0;if(/^cards/.test(o.name))o.material.visible=true});return 1})()' face:officer face:olga
