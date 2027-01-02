import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { demoData } from './data.mjs';
const here=path=>fileURLToPath(new URL(path,import.meta.url));
// 官网示例的顶栏已标明栏目，内容标题只描述画面，不改安装包里的文案。
const showcaseHeadings = new Map([
  ['注意力的流向', '这些天，我和 AI 聊了多少？'],
  ['我的品味', '那些我反复提过的话'],
  ['我的足迹', '留在年轮里的日子']
]);
const demo={
  name:'writetaste-demo',enforce:'pre',
  resolveId(id,from){
    if(id==='virtual:demo-data')return '\0demo-data';
    if(id==='./river.js'&&from?.split('?')[0]===here('../web/River.vue'))return here('topic-river.js');
    if(id==='./state.js'&&from?.split('?')[0]===here('../web/App.vue'))return here('state.js');
  },
  load(id){if(id==='\0demo-data')return 'export default '+JSON.stringify(demoData());},
  // 应用自带完整字体，官网只用裁剪过的，见 scripts/build-fonts.py。
  transform(code,id){
    if(id===here('../web/River.vue'))return code.replace('[0,.25,.5,.75,1]', '(props.data.showcase?[0,7/29,14/29,21/29,1]:[0,.25,.5,.75,1])');
    if(id===here('../web/style.css'))return code.replace(/@font-face\{[^}]*\}/g,'');
    if(id===here('../web/App.vue')){
      for(const [from,to] of showcaseHeadings){
        const heading='<h1>'+from+'</h1>';
        if(!code.includes(heading))this.error('官网示例标题未找到：'+from);
        code=code.replace(heading,'<h1>'+to+'</h1>');
      }
      const tasteCaption='只归拢你自己明确提过的要求，色块越大提得越多。';
      if(!code.includes(tasteCaption))this.error('官网示例的品味图注未找到');
      code=code.replace(tasteCaption,'<span class="taste-caption-wide">'+tasteCaption+'</span><span class="taste-caption-small">你提得越多，色块越大。</span>');
      return code;
    }
  }
};
export default defineConfig({
  root:here('.'),base:'/demo/',publicDir:here('../web/public'),plugins:[demo,vue()],
  build:{outDir:here('../../public/demo'),emptyOutDir:true,rollupOptions:{external:[/^\/fonts\//]}}
});
