import '@fontsource/noto-serif-sc/latin-600.css';
import '@fontsource/noto-serif-sc/chinese-simplified-600.css';
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './style.css';
createApp(App).use(createPinia()).mount('#app');
