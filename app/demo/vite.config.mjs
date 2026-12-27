import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { demoData } from './data.mjs';
const here=path=>fileURLToPath(new URL(path,import.meta.url));
const demo={
  name:'writetaste-demo',enforce:'pre',
  resolveId(id,from){
    if(id==='virtual:demo-data')return '\0demo-data';
    if(id==='./state.js'&&from?.split('?')[0]===here('../web/App.vue'))return here('state.js');
  },
  load(id){if(id==='\0demo-data')return 'export default '+JSON.stringify(demoData());},
  // 应用自带完整字体，官网只用裁剪过的，见 scripts/build-fonts.py。
  transform(code,id){if(id===here('../web/style.css'))return code.replace(/@font-face\{[^}]*\}/g,'');}
};
export default defineConfig({
  root:here('.'),base:'/demo/',publicDir:here('../web/public'),plugins:[demo,vue()],
  build:{outDir:here('../../public/demo'),emptyOutDir:true,rollupOptions:{external:[/^\/fonts\//]}}
});
