<script setup>
// 下拉选择：焦点一直留在按钮上，读屏通过 aria-activedescendant 知道当前高亮的选项。
import { computed, nextTick, onMounted, onUnmounted, ref, useId } from 'vue';
const props=defineProps({modelValue:[String,Number], options:{type:Array,required:true}, disabled:Boolean, plain:Boolean, label:String, id:String});
const emit=defineEmits(['update:modelValue']);
const root=ref(null), list=ref(null), open=ref(false), active=ref(0), up=ref(false), listId=useId();
const chosen=computed(()=>Math.max(0,props.options.findIndex(o=>o.value===props.modelValue)));
async function show(){
  if(open.value||props.disabled)return;
  active.value=chosen.value;up.value=false;open.value=true;
  root.value.querySelector('button').focus({preventScroll:true}); // Safari 点按钮不会自动聚焦
  await nextTick();
  if(!list.value)return;
  const box=root.value.getBoundingClientRect(), need=list.value.offsetHeight+14;
  up.value=window.innerHeight-box.bottom<need&&box.top>need;
}
function choose(i){open.value=false;const next=props.options[i]?.value;if(next!==undefined&&next!==props.modelValue)emit('update:modelValue',next);}
function key(event){
  if(event.ctrlKey||event.metaKey)return;
  const last=props.options.length-1, k=event.key;
  if(!open.value){
    if(['ArrowDown','ArrowUp','Enter',' '].includes(k)){event.preventDefault();void show();}
    return;
  }
  if(k==='Tab'){choose(active.value);return;}
  const to={ArrowDown:Math.min(last,active.value+1),ArrowUp:Math.max(0,active.value-1),Home:0,End:last}[k];
  if(to!==undefined)active.value=to;
  else if(k==='Enter'||k===' ')choose(active.value);
  else if(k==='Escape')open.value=false;
  else return;
  event.preventDefault();
}
const outside=event=>{if(!root.value?.contains(event.target))open.value=false;};
onMounted(()=>document.addEventListener('pointerdown',outside));
onUnmounted(()=>document.removeEventListener('pointerdown',outside));
</script>

<template>
  <div ref="root" :class="['pick',{plain,open,up}]">
    <button :id="id" type="button" role="combobox" class="pick-button" :aria-label="label" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="listId"
      :aria-activedescendant="open?listId+'-'+active:undefined" :disabled="disabled" @click="open?open=false:show()" @keydown="key" @blur="open=false">
      <span>{{options[chosen]?.label}}</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.200 6 8l4-3.800"/></svg>
    </button>
    <Transition name="pick"><ul v-if="open" :id="listId" ref="list" role="listbox" :aria-label="label" @pointerdown.prevent>
      <li v-for="(o,i) in options" :id="listId+'-'+i" :key="o.value" role="option" :aria-selected="i===chosen" :class="{active:i===active}" @pointermove="active=i" @click="choose(i)">
        <span>{{o.label}}</span><svg viewBox="0 0 14 14" aria-hidden="true"><path d="m2.500 7.500 3 3 6-7"/></svg>
      </li>
    </ul></Transition>
  </div>
</template>
