import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './styles.css';
import './styles/layout.css';

createApp(App).use(createPinia()).mount('#app');
